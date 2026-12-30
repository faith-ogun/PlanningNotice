"""The call server: Twilio rings, ConversationRelay hears and speaks, this decides what is said."""

from __future__ import annotations

import asyncio
import contextlib
import copy
import json
import os
import pathlib
import re
import secrets
import time
from collections.abc import AsyncIterator
from xml.sax.saxutils import escape, quoteattr

from dotenv import load_dotenv
from fastapi import FastAPI, Request, Response, WebSocket, WebSocketDisconnect
from twilio.request_validator import RequestValidator

import judge
import register
import spend
from backup import plain
from brain import CHANGING, HOLDING, WRITING, Brain, Draft, Token, by_code
from conversation import Call, asked_for_greeting, greeting, rang_us_greeting
from feed import FEEDS, shown_facts, with_pin

HERE = pathlib.Path(__file__).resolve().parent
load_dotenv(HERE / ".env")
LOGS = HERE / "logs"
HOSTED = bool(os.environ.get("K_SERVICE"))  # on Google Cloud Run

COUNCIL = os.environ.get("DEMO_COUNCIL", "Roscommon County Council")
NUMBER = os.environ.get("DEMO_NUMBER", "2660613")
CODE_WORD = os.environ.get("DEMO_CODE_WORD", "heather")
HOME = tuple(float(x) for x in os.environ.get("DEMO_HOME", "53.584,-8.152").split(","))  # a made-up resident's map point

SETTLED_AFTER = 0.5  # seconds without a new word before the answer is begun; new words come about every 0.25
FINISHED_AFTER = 0.25  # the same when the words end in a full stop or a question mark
DRAFTS_PER_TURN = 3
HEAR_OUT = 1.2  # seconds to wait for the rest when a sentence stops on a word that can't end one: "I'm afraid of the"
UNFINISHED = re.compile(r"(\b(the|an?|of|and|my|our|his|her|their|to|about|with|for|from|because|but|or|if|is|are|was|so|i'm|i'd|it's)[\s,]*|\.\.\.|\u2026)$", re.I)
WHOLE = re.compile(r"\b(yes|yeah|yep|no|nope|stop|pardon|sorry|thanks|thank you|goodbye|bye|ok|okay|go on|go ahead|work away|please|grand|lovely|fine|repeat|who|what|which|when|where|why|how|really)\b", re.I)
LISTENING = "Go on, I'm listening."
BACK_TO_LETTER = "Will I go back to your letter?"
NO_ANSWER_NOTE = "Nobody picked up. If your phone is on Do Not Disturb, turn that off and try again."
VOICEMAIL_NOTE = "Your voicemail picked up. If your phone is on Do Not Disturb, turn that off and try again."
SMALL_TALK = [*HOLDING, WRITING, CHANGING, LISTENING]  # said to fill a gap, so hearing one is not hearing an answer

FOUND_PAGE = "Got you. Our call will show on your screen now. Have you a minute?"
NO_PAGE = "I don't know those numbers, but we can talk all the same. Have you a minute?"
STILL_THERE, LEAVING = "Are you still there?", "I'll leave you be, so. Goodbye."
TIME_UP = "That's all the time there is on a test call. Thanks for trying it. Goodbye."
QUIET_FOR = 20  # seconds with nobody speaking before it asks, and again before it goes: a voicemail costs money too

@contextlib.asynccontextmanager
async def watch_the_meter(_: FastAPI) -> AsyncIterator[None]:
    """On the hosted server, the day's AI stop goes by Google's own meter, so a restart cannot reset it."""
    async def every_five_minutes() -> None:
        while True:
            with contextlib.suppress(Exception):  # the server's own count still holds if Google can't be asked
                spend.GOOGLE["eur"] = await asyncio.to_thread(spend.google_today, os.environ["AI_PROJECT"], Token.get())
            await asyncio.sleep(300)

    reading = asyncio.create_task(every_five_minutes()) if HOSTED and os.environ.get("AI_PROJECT") else None
    yield
    if reading:
        reading.cancel()


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=watch_the_meter)
app.include_router(judge.router)


def public_url() -> str:
    return os.environ.get("PUBLIC_URL", "").rstrip("/")


_record: dict[str, tuple[float, register.Application]] = {}


def record() -> register.Application:
    """The application this line talks about, looked up at most every six hours."""
    key = f"{COUNCIL} {NUMBER}"
    if key not in _record or time.monotonic() - _record[key][0] > 6 * 3600:
        _record[key] = (time.monotonic(), register.fetch(COUNCIL, NUMBER, HOME))
    return _record[key][1]


def from_twilio(url: str, params: dict, signature: str | None) -> bool:
    token = os.environ.get("TWILIO_AUTH_TOKEN", "")
    return bool(token and signature) and RequestValidator(token).validate(url, params, signature)


@app.get("/health")
def health() -> dict:
    return {"ok": True}


@app.post("/voice")
async def voice(request: Request) -> Response:
    form = dict(await request.form())
    query = f"?{request.url.query}" if request.url.query else ""
    if not from_twilio(f"{public_url()}/voice{query}", form, request.headers.get("X-Twilio-Signature")):
        return Response(status_code=403)
    feed = FEEDS.get(request.query_params.get("watch") or form.get("watch", ""))
    hello, dialled = greeting(CODE_WORD), ""
    if feed:
        hello = asked_for_greeting(feed.code_word)
    elif form.get("Direction") == "inbound" and not str(form.get("From", "")).startswith("client:"):
        hello, dialled = rang_us_greeting(), "yes"
        if why := await asyncio.to_thread(judge.LIMITS.closed):
            return Response(f'<?xml version="1.0" encoding="UTF-8"?><Response><Say language="en-GB">{escape(why)} Goodbye.</Say><Hangup/></Response>', media_type="text/xml")
    attributes = {
        "url": public_url().replace("https://", "wss://") + "/relay",
        "welcomeGreeting": hello,
        "language": "en-GB",
        "interruptible": "any",
        # On the first real call the line heard its own voice through the speaker and stopped itself.
        "echoPromptFiltering": "true",
        "ignoreBackchannel": "true",  # "yeah" and "mm" do not cut it off
        "hints": "work away, go on, go ahead, heather, wind turbine, footpath, lorries, planning, observation, L7135, L7086",
        "interruptSensitivity": os.environ.get("INTERRUPT_SENSITIVITY", "medium"),
        "dtmfDetection": "true",
        "turnDetection": "true",  # wait while the caller pauses to think
        "speechTimeout": "1200",  # the default, 2000, left 2.2 s of silence after half of all turns (30 Dec 2026)
        "turnMinSilence": "600",  # the default, 300, cut a caller off at "I'm afraid of the" (26 Dec 2026)
        "events": "speaker-events tokens-played",
        "partialPrompts": "true",  # the words so far, so the answer can be begun early
    }
    if os.environ.get("REHEARSAL"):  # test calls may try other settings; never set for real ones
        attributes.update({k: v for k, v in form.items() if k in ("interruptSensitivity", "echoPromptFiltering", "ignoreBackchannel", "turnMinSilence", "speechTimeout")})
    relay = " ".join(f"{k}={quoteattr(v)}" for k, v in attributes.items())
    told = "".join(f"<Parameter name={quoteattr(k)} value={quoteattr(v)}/>" for k, v in {"hello": hello, "watch": feed.id if feed else "", "dialled": dialled}.items() if v)
    xml = f'<?xml version="1.0" encoding="UTF-8"?><Response><Connect><ConversationRelay {relay}>{told}</ConversationRelay></Connect></Response>'
    return Response(xml, media_type="text/xml")


@app.post("/status")
async def call_status(request: Request) -> Response:
    """Twilio says how the ringing is going, for the judge's page."""
    form = dict(await request.form())
    if not from_twilio(f"{public_url()}/status?{request.url.query}", form, request.headers.get("X-Twilio-Signature")):
        return Response(status_code=403)
    if feed := FEEDS.get(request.query_params.get("watch", "")):
        state = form.get("CallStatus", "")
        if state == "ringing":
            feed.status("ringing")
        elif state in ("no-answer", "busy", "failed", "canceled"):
            feed.status("ended", {"no-answer": NO_ANSWER_NOTE, "busy": "That phone was busy."}.get(state, "The call didn't get through."))
        elif state == "completed":
            feed.status("ended")
    return Response(status_code=204)


class Log:
    """One line per event with the seconds since pick-up. Phone numbers and account details are never written.

    On the hosted server nothing anyone says is written down: only `summary`, which holds counts and times.
    """

    PRIVATE = {"from", "to", "forwardedFrom", "callerName", "accountSid", "customParameters", "sessionId", "parentCallSid"}

    def __init__(self) -> None:
        self.start = time.monotonic()
        self.turns = 0
        if not HOSTED:
            LOGS.mkdir(exist_ok=True)
        self.path = LOGS / time.strftime(f"call-%Y%m%d-%H%M%S-{secrets.token_hex(2)}.jsonl")  # calls can start together

    def summary(self, **counts) -> None:
        if HOSTED:
            print(json.dumps({"message": "call ended", "seconds": round(time.monotonic() - self.start), "turns": self.turns, **counts}), flush=True)

    def __call__(self, way: str, message: dict) -> None:
        self.turns += message.get("type") == "prompt" and message.get("last", True)
        if HOSTED:
            return
        kept = {k: v for k, v in message.items() if k not in self.PRIVATE}
        with self.path.open("a", encoding="utf-8") as f:
            f.write(json.dumps({"t": round(time.monotonic() - self.start, 3), "way": way, **kept}, ensure_ascii=False) + "\n")


@app.websocket("/relay")
async def relay(ws: WebSocket) -> None:
    url = public_url().replace("https://", "wss://") + "/relay"
    if not from_twilio(url, {}, ws.headers.get("X-Twilio-Signature")):
        await ws.close(code=1008)
        return
    await ws.accept()
    log = Log()
    call = Call(await asyncio.to_thread(record), CODE_WORD)
    call.saying = [greeting(CODE_WORD)]
    brain = Brain(call.app)
    brain.heard("user", "(answers the phone)")
    brain.heard("model", greeting(CODE_WORD))
    speaking: asyncio.Task | None = None
    last_said = unfinished = ""
    begun = True  # whether the caller has heard any of the latest reply
    thinking: asyncio.Task | None = None  # waiting for the words to settle
    draft: Draft | None = None
    drafts, so_far = 0, ""
    hearing_out = False
    letter_was_cut = False  # the reply now being given ends by offering to go back to the letter
    just_cut_in = False  # until the line has said something to its end again
    feed = None  # the judge's page, when there is one watching
    quiet_since: float | None = None  # when the last voice stopped
    asked_still_there = False
    dialled_in, digits = False, ""

    async def send(message: dict) -> None:
        log("out", message)
        if feed and message["type"] == "text" and message["token"].strip():
            feed.writes(brain.letter)
            feed.says(message["token"])
        await ws.send_text(json.dumps(message))

    async def say_alone(line: str, leave: bool = False) -> None:
        """Something the line says without being spoken to."""
        call.saying = [line]
        brain.heard("model", line)
        await send({"type": "text", "token": line + " ", "last": True})
        if leave:
            await send({"type": "end"})

    async def mind_the_clock() -> None:
        nonlocal quiet_since, asked_still_there
        began = time.monotonic()
        while True:
            await asyncio.sleep(0.5)
            if speaking and not speaking.done():
                continue
            if feed and time.monotonic() - began > judge.MAX_MINUTES * 60:
                return await say_alone(TIME_UP, leave=True)
            if quiet_since and time.monotonic() - quiet_since > QUIET_FOR:
                if asked_still_there:
                    return await say_alone(LEAVING, leave=True)
                asked_still_there, quiet_since = True, None
                await say_alone(STILL_THERE)

    async def think_ahead(words: str) -> None:
        """Begin the AI's answer on the words so far. Nothing is said until Twilio says the caller has finished."""
        nonlocal draft, drafts
        await asyncio.sleep(FINISHED_AFTER if re.search(r"[.?!]\s*$", words) else SETTLED_AFTER)
        still_finishing = speaking and not begun and not unfinished
        whole = f"{last_said if still_finishing else unfinished} {words}".strip()
        twin = brain.twin()
        if still_finishing:
            twin.unsaid()
        twin.heard("user", words)
        if drafts >= DRAFTS_PER_TURN or not brain.ready or by_code(copy.deepcopy(call), twin, whole) is not None:
            return  # the code will answer this one, and needs no time to think
        drafts += 1
        draft = Draft(twin)

    def drop_draft() -> None:
        nonlocal draft, thinking
        if thinking:
            thinking.cancel()
        if draft:
            draft.stop()
        thinking = draft = None

    async def speak(caller: str, early: Draft | None) -> None:
        nonlocal hearing_out, letter_was_cut
        # A word or two just after cutting in is the start of something: "Wish." ... "So is that..."
        only_begun = just_cut_in and len(caller.split()) <= 4 and not WHOLE.search(caller)
        if UNFINISHED.search(caller) or only_begun:
            hearing_out = True
            await asyncio.sleep(HEAR_OUT)
        hearing_out = False
        cut = letter_was_cut = call.letter_cut
        call.letter_cut = False
        lines = by_code(call, brain, caller)
        if lines is None and only_begun and not call.letter_due:
            lines = call.say([LISTENING])
        elif lines and cut and not call.finished and not call.letter_due and lines[-1].endswith("?") and "letter" not in lines[-1]:
            lines, call.offered_letter = call.say([*lines[:-1], BACK_TO_LETTER]), True
        if call.voicemail and feed:
            feed.status("ended", VOICEMAIL_NOTE)
        if early and lines is not None:
            early.stop()
        if lines is None and not brain.ready:
            lines = call.say(["I don't have an answer to that.", *call.catch_up()])
        if lines is not None:
            brain.heard("model", " ".join(lines))
            for i, line in enumerate(lines):
                await send({"type": "text", "token": line + " ", "last": i == len(lines) - 1})
            if call.finished:
                await send({"type": "end"})
            return
        call.saying = []
        go_back = cut and not call.letter_due
        async for line in brain.answer(caller, early, just_cut_in):
            if go_back and line.endswith("?"):
                continue  # one question at a time, and theirs was the letter
            call.saying.append(line)
            await send({"type": "text", "token": line + " ", "last": False})
        if go_back and not any(re.search(r"\bgoodbye\b", line, re.I) for line in call.saying):
            call.saying.append(BACK_TO_LETTER)
            call.offered_letter = True
            await send({"type": "text", "token": BACK_TO_LETTER + " ", "last": False})
        leaving = any(re.search(r"\bgoodbye\b", line, re.I) for line in call.saying)
        await send({"type": "text", "token": "", "last": True})
        if leaving:  # once it has said goodbye it says nothing more
            await send({"type": "end"})
        brain.heard("model", " ".join(call.saying))
        log("ai", {"type": "spend", "eur": round(brain.meter.spent, 6), "calls": brain.meter.calls, "held": brain.held + 1, "backed_up": brain.backed_up, "early": bool(early)})

    warming = asyncio.create_task(brain.warm_up()) if brain.ready else None
    minding = asyncio.create_task(mind_the_clock())
    try:
        while True:
            message = json.loads(await ws.receive_text())
            log("in", message)
            kind = message.get("type")
            if kind == "setup":
                told = message.get("customParameters") or {}
                dialled_in = bool(told.get("dialled"))
                if hello := told.get("hello"):
                    call.saying = [hello]
                    brain.history[-1]["parts"][0]["text"] = hello
                if feed := FEEDS.get(told.get("watch", "")):
                    feed.facts = shown_facts(call.app)
                    feed.status("connected")
                    feed.says(hello or greeting(CODE_WORD))
            elif kind == "dtmf" and dialled_in and not feed:  # the four numbers on their screen
                quiet_since, asked_still_there = time.monotonic(), False
                digits += str(message.get("digit", ""))
                if len(digits) >= 4:
                    if feed := with_pin(digits[:4]):
                        feed.facts = shown_facts(call.app)
                        feed.status("connected")
                    digits = ""
                    await say_alone(FOUND_PAGE if feed else NO_PAGE)
                continue
            elif kind == "info" and message.get("name") == "agentSpeaking":
                quiet_since = time.monotonic() if message.get("value") == "off" else None
                if message.get("value") == "off" and speaking and speaking.done():
                    just_cut_in = False  # an interrupt, if there was one, comes after this and sets it again
            elif kind == "info" and message.get("name") == "tokensPlayed":
                if feed:
                    feed.spoken(message.get("value", ""))
            elif kind in ("prompt", "dtmf"):
                quiet_since, asked_still_there = time.monotonic(), False
                if feed and kind == "prompt":
                    feed.hears(message.get("voicePrompt", ""), message.get("last", True))
            elif kind == "interrupt" and feed:
                feed.cut_in(message.get("utteranceUntilInterrupt", ""))
            if kind == "info" and message.get("name") == "agentSpeaking" and message.get("value") == "on":
                begun = True
            if kind == "prompt" and not message.get("last", True):
                words = plain(message.get("voicePrompt", ""))
                if words != so_far and not (words and plain(last_said).endswith(words)):  # a new word: what was begun no longer fits
                    drop_draft()
                    so_far = plain(message.get("voicePrompt", ""))
                    if speaking and not speaking.done() and not begun:  # they are still talking, so it says nothing yet
                        speaking.cancel()
                        hearing_out = False
                    thinking = asyncio.create_task(think_ahead(message.get("voicePrompt", "")))
            elif kind == "interrupt":
                drop_draft()
                so_far, just_cut_in = "", True
                if speaking and not speaking.done():
                    speaking.cancel()
                heard = message.get("utteranceUntilInterrupt", "")
                if len(heard.split()) >= 4 and heard.strip(" .") not in {line.strip(".") for line in SMALL_TALK}:
                    brain.cut_off(heard)
                    reading = [s for s in call.saying if brain.letter and s in brain.letter]
                    call.letter_cut = bool(reading) and plain(reading[-1]) not in plain(heard)
                else:  # talked over in its first word or two: they hadn't finished, so the two halves are one turn
                    heard = ""
                    unfinished = last_said
                    brain.unsaid()
                    call.letter_cut = call.letter_cut or letter_was_cut
                call.interrupted(heard)
            elif kind in ("prompt", "dtmf"):
                caller = "say that again" if kind == "dtmf" else message.get("voicePrompt", "")
                if speaking and not speaking.done():
                    speaking.cancel()
                if speaking and not begun and not unfinished:  # still finishing: the reply had not been heard yet
                    unfinished = last_said
                    brain.unsaid()
                    call.letter_cut = call.letter_cut or letter_was_cut
                begun = False
                brain.heard("user", caller)
                last_said, unfinished = f"{unfinished} {caller}".strip(), ""
                caller = last_said
                early = draft if draft and draft.fits(brain) else None
                if early:
                    draft = None  # it is in use now
                drop_draft()
                drafts, so_far = 0, ""
                speaking = asyncio.create_task(speak(caller, early))
    except WebSocketDisconnect:
        log("in", {"type": "closed"})
    finally:
        drop_draft()
        if feed:
            feed.status("ended")
        log.summary(how=feed.how if feed else "dialled in", letter=bool(brain.letter), ai_calls=brain.meter.calls, ai_eur=round(brain.meter.spent, 4), code_stepped_in=brain.backed_up)
        for task in (speaking, warming, minding):
            if task and not task.done():
                task.cancel()
        await brain.http.aclose()
