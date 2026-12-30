"""The AI model: answers open questions and writes the letter. It never has the last word on a fact.

Every sentence is checked before it is spoken. A sentence with a number that is not on the council's record,
or a reassurance nobody can stand over, is replaced.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import os
import re
import subprocess
import time
from collections.abc import AsyncIterator

import httpx

from backup import YES, Backup, plain
from register import Application, unsupported_numbers
from spend import Meter

MODEL = os.environ.get("MODEL", "gemini-4-hydrogen")
SECOND_TRY_AFTER = 0.5  # seconds
HOLD_AFTER = 1.2
GIVE_UP_AFTER = 3.0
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


class Brain:
    def __init__(self, app: Application) -> None:
        self.app = app
        self.meter = Meter()
        self.history: list[dict] = []
        self.letter = ""
        self.explained_health = False
        self.backup = Backup()
        self.held = -1
        self.backed_up = 0
        self.http = httpx.AsyncClient(timeout=httpx.Timeout(6, connect=3))
        self.project = os.environ.get("AI_PROJECT") or os.environ.get("SECRETS_PROJECT", "")

    @property
    def ready(self) -> bool:
        return bool(self.project) and self.meter.allowed()

    def url(self, method: str) -> str:
        return f"https://aiplatform.googleapis.com/v1/projects/{self.project}/locations/global/publishers/google/models/{MODEL}:{method}"

    async def warm_up(self) -> None:
        """Open the connection while the greeting plays, so the first answer isn't the slow one. Counting tokens is free."""
        await self.http.post(self.url("countTokens"), headers={"Authorization": f"Bearer {Token.get()}"}, json={"contents": [{"role": "user", "parts": [{"text": "hello"}]}]})

    def heard(self, who: str, text: str) -> None:
        """Keep the conversation as it really happened, including lines the code said."""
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
        """The last reply was never spoken, so it never happened."""
        if self.history and self.history[-1]["role"] == "model":
            self.history.pop()

    def must_write(self) -> bool:
        """The caller has just said yes to a letter, or asked for a change to it: the model has to use write_letter."""
        users = [h["parts"][0]["text"] for h in self.history if h["role"] == "user"]
        models = [h["parts"][0]["text"] for h in self.history if h["role"] == "model"]
        last = users[-1] if users else ""
        refused = re.match(r"\W*(no|nope|not)\b", last, re.I)
        agreed = bool(models and OFFERS_LETTER.search(models[-1]) and YES.search(plain(last)) and not refused)
        return agreed or bool(self.letter and "?" not in last and ASKS_FOR_LETTER.search(last))

    async def stream(self) -> AsyncIterator[tuple[str, str]]:
        """Yield ('text', piece) as it arrives, or ('letter', whole letter)."""
        body = {
            "systemInstruction": {"parts": [{"text": f"{SYSTEM}\n\nFACTS\n{facts(self.app)}"}]},
            "contents": self.history[-20:],
            "tools": [TOOL],
            "generationConfig": {"maxOutputTokens": 300, "temperature": 0.3, "thinkingConfig": {"thinkingLevel": "MINIMAL"}},
        }
        if self.must_write():
            body["toolConfig"] = {"functionCallingConfig": {"mode": "ANY", "allowedFunctionNames": ["write_letter"]}}
        usage: dict = {}
        try:
            async with self.http.stream("POST", self.url("streamGenerateContent"), params={"alt": "sse"}, json=body, headers={"Authorization": f"Bearer {Token.get()}"}) as reply:
                reply.raise_for_status()
                async for line in reply.aiter_lines():
                    if not line.startswith("data: "):
                        continue
                    chunk = json.loads(line[6:])
                    usage = chunk.get("usageMetadata", usage)
                    for part in chunk.get("candidates", [{}])[0].get("content", {}).get("parts", []):
                        if call := part.get("functionCall"):
                            yield "letter", call.get("args", {}).get("letter", "")
                        elif part.get("text") and not part.get("thought"):
                            yield "text", part["text"]
        finally:
            # Cut off or failed before Google sent its count: charge a full-length guess, never nothing.
            self.meter.add(MODEL, usage or {"promptTokenCount": len(json.dumps(body)) // 3, "candidatesTokenCount": 300})

    async def raced(self) -> AsyncIterator[tuple[str, str]]:
        """Pieces from the model. If the first try is slow to start, a second runs beside it and the quicker one wins."""
        queues: list[asyncio.Queue] = []
        tasks: list[asyncio.Task] = []
        failed: set[int] = set()

        async def pump(n: int, queue: asyncio.Queue) -> None:
            begun = False
            try:
                async with contextlib.aclosing(self.stream()) as pieces:
                    async for piece in pieces:
                        begun = True
                        await queue.put(piece)
                await queue.put(None)
            except httpx.HTTPError as error:
                if begun:
                    await queue.put(error)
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
                    if len(queues) == 1 and (failed or time.monotonic() - began > SECOND_TRY_AFTER) and self.meter.allowed():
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

    async def answer(self, caller: str = "") -> AsyncIterator[str]:
        """The reply, one checked sentence at a time. The caller is never left in silence.

        Nothing yet after HOLD_AFTER seconds: a short holding line. Nothing after GIVE_UP_AFTER: the code answers.
        """
        self.backup.listen(caller)
        lines = self.sentences()
        following = asyncio.ensure_future(anext(lines, None))
        spoken = False
        try:
            done, _ = await asyncio.wait({following}, timeout=HOLD_AFTER)
            if not done:
                self.held += 1
                yield HOLDING[self.held % len(HOLDING)]
                done, _ = await asyncio.wait({following}, timeout=GIVE_UP_AFTER - HOLD_AFTER)
            while done and (line := following.result()) is not None:
                spoken = True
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
            kind, said = self.backup.reply(caller, bool(self.letter))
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
        if not re.search(r"\b(object|against|oppose|stop it|refuse)", said):  # nobody is made to object
            kept = [re.sub(r"\bI am writing to object to (this|the) (development|application|proposal|plan)( because of)?", r"I am writing about \1 \2. I am worried about", s) for s in kept]
        if not kept:
            return ["I didn't get that down right. Would you tell me again what you'd like to say to the council?"]
        kept = [s for s in kept if not HEALTH.search(s)]
        if not kept:
            return [HEALTH_LEFT_OUT, "What would you like to ask the council to do about it?"]
        first = not self.letter
        self.letter = " ".join(kept)
        opening = "Here it is, nice and slow, so you can check it." if first else "That's in. Here's how it reads now."
        explain = []
        told = any(h["role"] == "model" and re.search(r"form doesn't allow", h["parts"][0]["text"]) for h in self.history)
        if HEALTH.search(said) and not self.explained_health and not told:
            self.explained_health, explain = True, [HEALTH_LEFT_OUT]
        return [*explain, opening, *kept, "Would you change anything?"]
