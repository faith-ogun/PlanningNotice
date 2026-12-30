"""The AI model: answers open questions and writes the letter. It never has the last word on a fact.

Every sentence is checked before it is spoken. A sentence with a number that is not on the council's record,
or a reassurance nobody can stand over, is replaced.
"""

from __future__ import annotations

import asyncio
import contextlib
import copy
import json
import os
import re
import subprocess
import time
from collections.abc import AsyncIterator

import httpx

from backup import WORRIES, Backup, not_theirs, plain, topics
from conversation import Call
from register import Application, unsupported_numbers
from spend import Meter

# Two different models, so that one crowded service can't leave the caller waiting. On 30 Dec 2026 gemini-4-hydrogen
# stalled for 3 s or more on half its answers, on every endpoint, while gemini-3.7-flash in the EU never did.
MODELS = [tuple(m.split("@")) for m in os.environ.get("MODELS", "gemini-3.7-flash@eu,gemini-4-hydrogen@global").split(",")]
HOSTS = {"global": "aiplatform.googleapis.com", "eu": "aiplatform.eu.rep.googleapis.com"}
TRIES = 3
SECOND_TRY_AFTER = 0.5  # seconds, and as long again before the third
HOLD_AFTER = 0.9
GIVE_UP_AFTER = 2.4
LETTER_GIVE_UP_AFTER = 2.8  # two of these seconds are spent saying that it is being written
WRITING, CHANGING = "I'll write that down for you now.", "I'll change that for you now."  # said while the letter is written
HOLDING = ["Let me see now.", "One second now.", "Bear with me now."]
UNSURE = "The council's record doesn't say, so I won't guess."

# Found in testing on 26 Dec 2026: asked how near the turbine was, a model said "you can barely hear a peep out of it".
ASSURANCE = re.compile(
    r"\b(hear|noisy|noise)\b.*\b(barely|hardly|won't|can't|cannot|not be able|peep)\b|\b(barely|hardly|won't|can't|cannot)\b.*\bhear\b"
    r"|\b(perfectly|completely|totally|quite) safe\b|\bis safe\b|\bharmless\b|\bno (danger|risk|effect)\b"
    r"|\b(don't|no need to|nothing to) worry\b|\bguarantee|\bwell clear\b|\bwill (definitely|certainly)\b"
    r"|\b(you'll|you will|they'll|they will) (win|refuse|grant|reject|approve)\b",
    re.I,
)

# The council's Form No. 5 does not allow special category data (health among them) and says breaking its format
# rules "shall invalidate the submission". Letters are also published online. Form read 23 Dec 2026.
HEALTH = re.compile(
    r"\b(asthma\w*|lungs?|chest|heart (condition|trouble|attack|problem)\w*|cancer|illness|disease|disab\w+|autis\w+|dementia|alzheimer\w*"
    r"|migraines?|epilep\w+|medical|medication|depress\w+|anxiety|stroke|copd|pacemaker|deaf|blind|pregnan\w+|parkinson\w*|diabet\w+)\b"
    r"|\b(my|his|her|our|their|\w+'s) health\b|\b(is|are|am|be|been|very|gets?) (sick|ill|unwell)\b",
    re.I,
)
HEALTH_LEFT_OUT = "I've left out the part about health. The council puts letters online, and its form doesn't allow health details."

# On a test call (30 Dec 2026) the model read a letter aloud as ordinary talk, so it was never checked or kept.
READS_LIKE_A_LETTER = re.compile(r"""^["'\u201c\u2018]?\s*(I('m| am) (writing|also|very )?\s*(worried|concerned|about|to)|I (would (like to )?)?ask (the council|that|for)|Finally, I|Please (put|make|require|set|ensure))""", re.I)
ASKS_FOR_LETTER = re.compile(r"\b(put|write|include|add|take out|remove|change)\b.*\b(letter|that|it|them|council|in|out|sentence)\b", re.I)
OFFERS_LETTER = re.compile(r"\b(put|write|add|include)\b[^?]*\b(letter|council)\b[^?]*\?", re.I)

CHANGES = re.compile(r"\b(change|instead|rather|also|as well|too|remove|without|leave out|leave that out|shorter|longer|mention|say|don't say|start again|stronger|wrong|not right)\b", re.I)

# "What do I do about that?" is not a yes, though it has "do" in it (30 Dec 2026).
AGREES = re.compile(r"((oh|ah|well|sure|right|um|and) )*(yes|yeah|yep|ya|aye|please|do\b(?! (i|you|they|we))|sure|ok|okay|go on|go ahead|go for it|work away|grand|perfect|lovely|i would|i d (like|love) (that|to)|i ll|that d be|that would be|if you (would|could|like|don t mind)|might as well|you (may|might) as well|put (it|that)|write (it|that))\b")

SYSTEM = """You are PlanningNotice, an automated phone line in Ireland. You ring people when a planning application is lodged near their home. You are not the council. You are talking to an older person on the phone.

How you talk:
- One or two short sentences, in plain, warm, everyday words. No lists, no headings, no symbols.
- Never argue for or against the building. The caller decides what they think.
- End with a short question only when it helps them go on.

What you may say:
- Only what is in FACTS. If FACTS doesn't answer it, say the council's record doesn't say. Never estimate, compare, or fill a gap.
- Never tell them something is safe, quiet, far enough away or nothing to worry about, and never predict what the council will decide.
- Say a road as separate characters, like L 7 1 3 5.

The letter:
- When they tell you a worry or something they want, and it's clear they'd like it in a letter, call write_letter. If you're not sure, ask if they'd like you to put that to the council.
- The letter is in the first person, in their words, polite, under 90 words. Ask the council for something they can do, such as a limit on night noise or a traffic plan. Put in every worry they gave you, including the value of their home, but never a figure they didn't give you.
- Write a worry as a worry, not as a certainty: "I am worried about the value of my home", never "it will take the value off my home".
- Never say they object to it, or support it, unless they said so themselves. Never add a reason or a request they didn't give, except a practical step for a worry they raised.
- Start straight away with what they want to say. Leave out the council's name, the reference and the distance.
- Never put anyone's health in the letter, not even in passing. The council's form doesn't allow it. Ask for the thing that would help instead, such as controlling dust.
- If they ask for a change, call write_letter again with the whole new letter.
- When they're happy with it, say it's done and ask if there's anything else."""

TOOL = {
    "functionDeclarations": [
        {
            "name": "write_letter",
            "description": "Write or rewrite the caller's letter to the council. It is read aloud to them straight away.",
            "parameters": {
                "type": "OBJECT",
                "properties": {"letter": {"type": "STRING", "description": "The body of the letter only: no address, greeting, date or signature."}},
                "required": ["letter"],
            },
        }
    ]
}


def facts(app: Application) -> str:
    lines = [f"- Council: {app.council}. Reference: {app.number}. Status on the record: {app.status or 'not given'}."]
    if app.distance_km is not None:
        lines.append(f"- It is {app.distance_km:.1f} kilometres from the caller's home, in a straight line.")
    lines.append("- The council charges 20 euro to take a letter, paid to the council on its own page. This line is free.")
    lines.append("- There is no closing date on the record yet.")
    lines.append("- Who applied: you don't read out names. The name is on the council's own page.")
    lines.append(f"- What the applicant says it is: {app.description}")
    return "\n".join(lines)


def checked(sentence: str, app: Application) -> str:
    """The sentence if it can be stood over, otherwise a plain 'I won't guess'."""
    return UNSURE if unsupported_numbers(sentence, app) or ASSURANCE.search(sentence) else sentence


def by_code(call: Call, brain: Brain, caller: str) -> list[str] | None:
    """What the code says by itself, or None for the AI. The caller's words must already be in the conversation."""
    brain.backup.listen(caller)
    call.has_letter, call.letter_due = bool(brain.letter), brain.must_write()
    said, offered, call.offered_letter = plain(caller), call.offered_letter, False
    go_back = offered and "?" not in caller and AGREES.match(said)
    read_again = re.search(r"\bread\b.*\b(again|back|out|it)\b|\b(say|repeat) (it|that)\b|\bpardon\b", said)
    if brain.letter and (go_back or read_again):
        return call.say(["Here it is again.", *re.split(r"(?<=[.!?])\s+", brain.letter), "Would you change anything?"])  # word for word
    return call.reply(caller)


class Token:
    value, until = "", 0.0

    @classmethod
    def get(cls) -> str:
        if time.time() > cls.until:
            if os.environ.get("K_SERVICE"):  # on Cloud Run
                import google.auth
                import google.auth.transport.requests

                credentials, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
                credentials.refresh(google.auth.transport.requests.Request())
                cls.value = credentials.token
            else:
                cls.value = subprocess.run(["gcloud", "auth", "print-access-token"], capture_output=True, text=True, check=True).stdout.strip()
            cls.until = time.time() + 45 * 60
        return cls.value


class Draft:
    """An answer begun on the caller's words so far, while Twilio still waits to be sure they have finished.

    It works on a copy of the conversation, so a draft that is thrown away leaves nothing behind but its cost.
    """

    def __init__(self, twin: Brain) -> None:
        self.brain = twin
        self.failed = False
        self.queue: asyncio.Queue = asyncio.Queue()
        self.task = asyncio.create_task(self.run())

    async def run(self) -> None:
        try:
            async with contextlib.aclosing(self.brain.sentences()) as lines:
                async for line in lines:
                    await self.queue.put(line)
            await self.queue.put(None)
        except httpx.HTTPError as error:
            self.failed = True
            await self.queue.put(error)

    def fits(self, brain: Brain) -> bool:
        """Only if every word is the same. One word more can turn a yes into a no."""
        return not self.failed and [(h["role"], plain(h["parts"][0]["text"])) for h in self.brain.history] == [(h["role"], plain(h["parts"][0]["text"])) for h in brain.history]

    async def sentences(self) -> AsyncIterator[str]:
        try:
            while (line := await self.queue.get()) is not None:
                if isinstance(line, Exception):
                    raise line
                yield line
        finally:
            self.stop()

    def stop(self) -> None:
        self.task.cancel()


class Brain:
    def __init__(self, app: Application) -> None:
        self.app = app
        self.meter = Meter()
        self.history: list[dict] = []
        self.letter = ""
        self.explained_health = False
        self.before = ("", False)
        self.backup = Backup()
        self.held = -1
        self.backed_up = 0
        self.http = httpx.AsyncClient(timeout=httpx.Timeout(6, connect=3))
        self.project = os.environ.get("AI_PROJECT") or os.environ.get("SECRETS_PROJECT", "")

    @property
    def ready(self) -> bool:
        return bool(self.project) and self.meter.allowed()

    def url(self, method: str, which: int = 0) -> str:
        model, place = MODELS[which]
        return f"https://{HOSTS[place]}/v1/projects/{self.project}/locations/{place}/publishers/google/models/{model}:{method}"

    async def warm_up(self) -> None:
        """Open the connection while the greeting plays, so the first answer isn't the slow one. Counting tokens is free."""
        hello = {"contents": [{"role": "user", "parts": [{"text": "hello"}]}]}
        await asyncio.gather(*(self.http.post(self.url("countTokens", n), headers={"Authorization": f"Bearer {Token.get()}"}, json=hello) for n in range(len(MODELS))))

    def heard(self, who: str, text: str) -> None:
        """Keep the conversation as it really happened, including lines the code said."""
        if who == "user":
            self.before = (self.letter, self.explained_health)
        if self.history and self.history[-1]["role"] == who:
            self.history[-1]["parts"][0]["text"] += " " + text
        else:
            self.history.append({"role": who, "parts": [{"text": text}]})

    def cut_off(self, heard: str) -> None:
        """Keep only what the caller really heard of the last thing said."""
        if self.history and self.history[-1]["role"] == "model":
            self.history[-1]["parts"][0]["text"] = heard.strip() + " (cut off here)"
        else:
            self.heard("model", heard.strip() + " (cut off here)")

    def unsaid(self) -> None:
        """The last reply was never spoken, so it never happened, and neither did a letter written for it."""
        self.letter, self.explained_health = self.before
        if self.history and self.history[-1]["role"] == "model":
            self.history.pop()

    def twin(self) -> Brain:
        """A copy to think ahead with. The cost counter and the connection are shared."""
        twin = copy.copy(self)
        twin.history, twin.backup = copy.deepcopy(self.history), copy.deepcopy(self.backup)
        return twin

    def must_write(self) -> bool:
        """The caller has just said yes to a letter, or asked for a change to it: the model has to use write_letter."""
        users = [h["parts"][0]["text"] for h in self.history if h["role"] == "user"]
        models = [h["parts"][0]["text"] for h in self.history if h["role"] == "model"]
        last = users[-1] if users else ""
        agreed = bool(models and OFFERS_LETTER.search(models[-1]) and AGREES.match(plain(last)) and "?" not in last)
        return agreed or bool(self.letter and "?" not in last and ASKS_FOR_LETTER.search(last))

    def may_write(self) -> bool:
        """Some models write a letter at the first worry. They only get the tool once a letter has been asked for."""
        said = [h["parts"][0]["text"] for h in self.history if h["role"] == "user"]
        if said and "?" in said[-1] and not ASKS_FOR_LETTER.search(said[-1]):
            return False  # "Is that right behind my house?" was answered with the letter (30 Dec 2026)
        if self.letter:  # a plain "Yes." had the letter written all over again (30 Dec 2026)
            last = said[-1] if said else ""
            return bool(ASKS_FOR_LETTER.search(last) or topics(last) or CHANGES.search(last))
        users = " ".join(said)
        return bool( ASKS_FOR_LETTER.search(users) or re.search(r"\b(letter|tell them|object)\b", users, re.I))

    async def stream(self, which: int = 0) -> AsyncIterator[tuple[str, str]]:
        """Yield ('text', piece) as it arrives, or ('letter', whole letter)."""
        model = MODELS[which][0]
        body = {
            "systemInstruction": {"parts": [{"text": f"{SYSTEM}\n\nFACTS\n{facts(self.app)}"}]},
            "contents": self.history[-20:],
            "tools": [TOOL],
            "generationConfig": {"maxOutputTokens": 300, "temperature": 0.3, "thinkingConfig": {"thinkingLevel": "MINIMAL" if "hydrogen" in model else "LOW"}},
        }
        got = 0
        if self.must_write():
            body["toolConfig"] = {"functionCallingConfig": {"mode": "ANY", "allowedFunctionNames": ["write_letter"]}}
        elif not self.may_write():
            body["toolConfig"] = {"functionCallingConfig": {"mode": "NONE"}}
        usage: dict = {}
        try:
            async with self.http.stream("POST", self.url("streamGenerateContent", which), params={"alt": "sse"}, json=body, headers={"Authorization": f"Bearer {Token.get()}"}) as reply:
                reply.raise_for_status()
                async for line in reply.aiter_lines():
                    if not line.startswith("data: "):
                        continue
                    chunk = json.loads(line[6:])
                    usage = chunk.get("usageMetadata", usage)
                    for part in chunk.get("candidates", [{}])[0].get("content", {}).get("parts", []):
                        got += len(json.dumps(part))
                        if call := part.get("functionCall"):
                            yield "letter", call.get("args", {}).get("letter", "")
                        elif part.get("text") and not part.get("thought"):
                            yield "text", part["text"]
        finally:
            # Cut off or failed before Google sent its count: charge for all that was sent and a sentence or two, never nothing.
            self.meter.add(model, usage or {"promptTokenCount": len(json.dumps(body)) // 3, "candidatesTokenCount": 60 + got // 3})

    async def raced(self) -> AsyncIterator[tuple[str, str]]:
        """Pieces from the models. If the first try is slow to start, others run beside it and the quickest one wins."""
        queues: list[asyncio.Queue] = []
        tasks: list[asyncio.Task] = []
        failed: set[int] = set()

        async def pump(n: int, queue: asyncio.Queue) -> None:
            begun = False
            try:
                async with contextlib.aclosing(self.stream(n % len(MODELS))) as pieces:
                    async for piece in pieces:
                        begun = True
                        await queue.put(piece)
                await queue.put(None)
            except Exception as error:  # whatever went wrong, it must never look like "still waiting"
                if begun:
                    await queue.put(httpx.ReadError(str(error)))
                else:
                    failed.add(n)

        def start() -> None:
            queues.append(asyncio.Queue())
            tasks.append(asyncio.create_task(pump(len(tasks), queues[-1])))

        try:
            start()
            began, winner = time.monotonic(), None
            while winner is None:
                winner = next((queue for queue in queues if not queue.empty()), None)
                if winner is None:
                    if len(queues) < TRIES and (len(failed) == len(queues) or time.monotonic() - began > SECOND_TRY_AFTER * len(queues)) and self.meter.allowed():
                        start()
                    elif len(failed) == len(queues):
                        raise httpx.ReadTimeout("the model did not answer")
                    await asyncio.sleep(0.02)
            for queue, task in zip(queues, tasks):
                if queue is not winner:
                    task.cancel()
            while (piece := await winner.get()) is not None:
                if isinstance(piece, Exception):
                    raise piece
                yield piece
        finally:
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)

    async def answer(self, caller: str = "", draft: Draft | None = None, just_cut_in: bool = False) -> AsyncIterator[str]:
        """The reply, one checked sentence at a time. The caller is never left in silence.

        Nothing yet after HOLD_AFTER seconds: a short holding line, unless they have just cut in: then it would talk
        over them again. Nothing after GIVE_UP_AFTER: the code answers.
        """
        lines = draft.sentences() if draft else self.sentences()
        following = asyncio.ensure_future(anext(lines, None))
        spoken, letter_due = False, self.must_write()
        try:
            if letter_due:  # a letter arrives whole, so it is the slowest answer: say what is happening
                yield CHANGING if self.letter else WRITING
                done, _ = await asyncio.wait({following}, timeout=LETTER_GIVE_UP_AFTER)
            else:
                done, _ = await asyncio.wait({following}, timeout=HOLD_AFTER)
            if not done and not letter_due:
                if not just_cut_in:
                    self.held += 1
                    yield HOLDING[self.held % len(HOLDING)]
                done, _ = await asyncio.wait({following}, timeout=GIVE_UP_AFTER - HOLD_AFTER)
            while done and (line := following.result()) is not None:
                spoken = True
                if draft:
                    self.letter, self.explained_health = draft.brain.letter, draft.brain.explained_health
                yield line
                following = asyncio.ensure_future(anext(lines, None))
                done, _ = await asyncio.wait({following}, timeout=GIVE_UP_AFTER)
        except httpx.HTTPError:
            pass
        finally:
            if not following.done():
                following.cancel()
            await asyncio.gather(following, return_exceptions=True)
            await lines.aclose()
        if not spoken:
            self.backed_up += 1
            kind, said = self.backup.reply(caller, bool(self.letter), letter_due)
            for line in self.read_back(said[0]) if kind == "letter" else said:
                yield line

    async def sentences(self) -> AsyncIterator[str]:
        waiting, unsure, letter, dictated = "", False, False, []
        async with contextlib.aclosing(self.raced()) as pieces:
            async for kind, piece in pieces:  # read to the end, so Google's token count is always seen
                if kind == "letter" and not letter:
                    letter = True
                    for line in self.read_back(piece):
                        yield line
                if letter:
                    continue
                waiting += piece
                while match := re.match(r"\s*(.+?[.!?][\"\u201d']?)(?=\s)", waiting, re.S):
                    waiting = waiting[match.end():]
                    if dictated or READS_LIKE_A_LETTER.search(match.group(1).strip()):
                        dictated.append(match.group(1).strip())  # a letter in disguise: held back and checked whole
                        continue
                    line = checked(match.group(1).strip(), self.app)
                    if line != UNSURE or not unsure:
                        yield line
                    unsure = unsure or line == UNSURE
        if dictated and not letter and self.letter and not self.may_write():
            return  # they asked something, and it began to read the letter: that is no answer
        if dictated and not letter:
            whole = [s for s in [*dictated, waiting.strip()] if s and not s.endswith("?")]
            for line in self.read_back(re.sub("[\"\u201c\u201d]", "", " ".join(whole))):
                yield line
            return
        if waiting.strip() and not letter and ((line := checked(waiting.strip(), self.app)) != UNSURE or not unsure):
            yield line

    def read_back(self, letter: str) -> list[str]:
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", letter.strip()) if s.strip()]  # not inside '1.1'
        # A sentence with a figure nobody can stand over is left out of the letter altogether.
        kept = [s for s in sentences if not unsupported_numbers(s, self.app)]
        said = " ".join(h["parts"][0]["text"] for h in self.history if h["role"] == "user").lower()
        guessed = [s for s in kept if not_theirs(s, said)]
        if guessed:  # what they did say in the same sentence goes back in, in the code's words
            kept = [s for s in kept if s not in guessed]
            lost = topics(" ".join(guessed)) & set(self.backup.worries) - topics(" ".join(kept))
            kept += [WORRIES[i][2] for i in sorted(lost)]
        if not re.search(r"\b(object|against|oppose|stop it|refuse)", said):  # nobody is made to object
            kept = [re.sub(r"\bI am writing to object to (this|the) (development|application|proposal|plan)( because of)?", r"I am writing about \1 \2. I am worried about", s) for s in kept]
        if not kept:
            return ["I didn't get that down right. Would you tell me again what you'd like to say to the council?"]
        kept = [s for s in kept if not HEALTH.search(s)]
        if not kept:
            return [HEALTH_LEFT_OUT, "What would you like to ask the council to do about it?"]
        first = not self.letter
        if first:  # every worry they gave goes in, whatever the model left out
            kept += [WORRIES[i][2] for i in sorted(set(self.backup.worries) - topics(" ".join(kept)))]
        self.letter = " ".join(kept)
        opening = "Here it is, nice and slow, so you can check it." if first else "That's in. Here's how it reads now."
        explain = []
        told = any(h["role"] == "model" and re.search(r"form doesn't allow", h["parts"][0]["text"]) for h in self.history)
        if HEALTH.search(said) and not self.explained_health and not told:
            self.explained_health, explain = True, [HEALTH_LEFT_OUT]
        return [*explain, opening, *kept, "Would you change anything?"]
