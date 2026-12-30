"""Talk to the line by typing, with no phone and no Twilio cost. The AI model is real, so it costs a little.

    python3 server/talk.py                       # type your side
    python3 server/talk.py "Is it near me?" ...  # or give the lines to say
"""

from __future__ import annotations

import asyncio
import os
import pathlib
import sys
import time

from dotenv import load_dotenv

load_dotenv(pathlib.Path(__file__).resolve().parent / ".env")

import app as server  # noqa: E402  (settings must load first)
import register  # noqa: E402
from brain import MODELS, Brain, by_code  # noqa: E402
from conversation import Call, greeting  # noqa: E402


async def main() -> None:
    call = Call(register.fetch(server.COUNCIL, server.NUMBER, server.HOME), server.CODE_WORD)
    brain = Brain(call.app)
    brain.heard("user", "(answers the phone)")
    brain.heard("model", greeting(server.CODE_WORD))
    await brain.warm_up()
    print(f"LINE   {greeting(server.CODE_WORD)}")
    script = iter(sys.argv[1:])
    while not call.finished:
        said = next(script, None) if len(sys.argv) > 1 else input("YOU    ")
        if said is None:
            break
        if len(sys.argv) > 1:
            print(f"YOU    {said}")
        brain.heard("user", said)
        start, first, lines = time.perf_counter(), None, by_code(call, brain, said)
        who = "code" if lines is not None else "AI"
        if lines is None:
            lines = []
            async for line in brain.answer(said):
                first = first or time.perf_counter() - start
                lines.append(line)
        brain.heard("model", " ".join(lines))
        print(f"LINE   {' '.join(lines)}   [{who}{f', {first:.2f} s' if first else ''}]")
    print(f"\n{' then '.join(m for m, _ in MODELS)}: {brain.meter.calls} AI calls, EUR {brain.meter.spent:.5f}")
    await brain.http.aclose()


if __name__ == "__main__":
    asyncio.run(main())
