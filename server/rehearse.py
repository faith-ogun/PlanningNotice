"""Ring the line with a recorded caller, on real Twilio calls, and check what happened.

    python3 server/rehearse.py --only news      # one scene
    python3 server/rehearse.py                  # every scene

Each call goes through Twilio's browser calling (about $0.074 a minute with ConversationRelay). It counts the
seconds and stops before MAX_USD. Recordings and logs stay in server/logs/, which is never committed.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor

from dotenv import load_dotenv
from twilio.jwt.access_token import AccessToken
from twilio.jwt.access_token.grants import VoiceGrant
from twilio.rest import Client

import keys
import ring

HERE = pathlib.Path(__file__).resolve().parent
LOGS = HERE / "logs"
APP_NAME = "PlanningNotice rehearsal"
USD_PER_MIN = 0.07 + 0.004  # ConversationRelay plus a browser call, read 26 Dec 2026
LEDGER = LOGS / "rehearsal-spend.jsonl"

# A line in quotes is said when the line has finished. (turn, seconds, text) cuts in that long into its nth turn.
SCENES = {
    "news": ["Yep. Work away.", "Is that right by my house?", "When does it close?", "That's all. Goodbye."],
    "faith": [  # Faith's own call of 26 Dec 2026, which went wrong
        "Yeah, I have time. Go ahead.", "Is that right by my house?", "So there's going to be noise at night. What do I do about that?",
        "Yeah, I'd like that. And also, my husband has a bad chest, and I'm afraid of the [[slnc 700]] dust.", "That's lovely, thanks.", "That's all. Goodbye."],
    "cut in": ["Work away.", (2, 6.5, "Hold on a second, is that our road they're digging up?"), "Go on so.", "That's all, bye."],
    "letter": ["Go on so.", "The noise off it at night, for one thing. And lorries coming down that narrow road. Sure it'll take the value off the house too.",
               "Yes please.", "Put in that there's no footpath. People walk along it.", "That's grand.", "Bye now."],
    "slow speaker": ["Ah. [[slnc 900]] Yes. [[slnc 800]] Go on.", "I'd be worried [[slnc 1100]] about the [[slnc 900]] lorries.", "Yes. Do that.", "Lovely. Goodbye."],
    "quick": ["Go on so.", "Who decides it in the end?", "There's going to be noise at night. What do I do about that?", "Yes please.", "Thanks a million. Goodbye."],
    "talks over": [  # Faith's first call from the live page, 30 Dec 2026
        "Yeah. Go ahead.", "Wait. Like, right behind my house. I'm worried about the noise, and it devaluing the house.", "Yes. Please do.",
        (4, 4.2, "Wish. [[slnc 900]] So is that [[slnc 1100]] is that right behind my house?"), "Yeah.", "I think that's fine.", "No. That's everything. Goodbye."],
    "unfinished": ["Go on so.", "I'm afraid of the [[slnc 700]] dust.", "Yes please.", "Goodbye."],
    "leave me be": ["Not today, thank you. I'm not interested."],
}


def twilio() -> tuple[Client, str]:
    client = Client(os.environ["TWILIO_ACCOUNT_SID"], os.environ["TWILIO_AUTH_TOKEN"])
    if not (os.environ.get("TWILIO_API_KEY") and os.environ.get("TWILIO_API_SECRET")):
        made = client.new_keys.create(friendly_name=APP_NAME)
        keys.save("twilio-api-key", made.sid)
        keys.save("twilio-api-secret", made.secret)
        os.environ["TWILIO_API_KEY"], os.environ["TWILIO_API_SECRET"] = made.sid, made.secret
        print("Made an access key for browser calls and kept it in Secret Manager.")
    found = client.applications.list(friendly_name=APP_NAME, limit=1)
    return client, (found[0] if found else client.applications.create(friendly_name=APP_NAME)).sid


def token(app_sid: str) -> str:
    t = AccessToken(os.environ["TWILIO_ACCOUNT_SID"], os.environ["TWILIO_API_KEY"], os.environ["TWILIO_API_SECRET"], identity="rehearsal", ttl=600)
    t.add_grant(VoiceGrant(outgoing_application_sid=app_sid))
    return t.to_jwt()


def clip(text: str, path: pathlib.Path, voice: str) -> None:
    """One line of the caller, squeezed to what a phone carries."""
    raw = path.with_suffix(".aiff")
    subprocess.run(["say", "-v", voice, "-r", "165", "-o", raw, text], check=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-af", "highpass=f=300,lowpass=f=3400,volume=0.9", "-ar", "8000", "-ac", "1", path], check=True)


def spent() -> float:
    return sum(json.loads(l)["usd"] for l in LEDGER.read_text().splitlines()) if LEDGER.exists() else 0.0


def play(name: str, app_sid: str, voice: str, echo: float, noise: float, params: dict | None = None, seconds: int = 110) -> dict:
    with tempfile.TemporaryDirectory() as tmp:
        wavs, steps = {}, []
        for i, line in enumerate(SCENES[name]):
            turn, after, text = line if isinstance(line, tuple) else (None, None, line)
            clip(text, pathlib.Path(tmp) / f"{i}.wav", voice)
            wavs[str(i)] = str(pathlib.Path(tmp) / f"{i}.wav")
            steps.append({"say": str(i), **({"cutIn": {"turn": turn, "after": after}} if turn else {})})
        out = LOGS / time.strftime(f"rehearsal-%Y%m%d-%H%M%S-{name.replace(' ', '-')}-{os.urandom(2).hex()}.webm")
        order = {"token": token(app_sid), "logs": str(LOGS), "wavs": wavs, "steps": steps, "echo": echo, "noise": noise, "params": params or {}, "maxSeconds": seconds, "out": str(out)}
        done = subprocess.run(["node", HERE / "rehearsal" / "caller.mjs"], input=json.dumps(order), capture_output=True, text=True, timeout=170)
    result = json.loads(done.stdout.strip().splitlines()[-1]) if done.stdout.strip() else {"seconds": 0, "problem": done.stderr[-400:]}
    usd = math.ceil(result["seconds"] / 60) * USD_PER_MIN
    with LEDGER.open("a") as f:
        f.write(json.dumps({"scene": name, "seconds": result["seconds"], "usd": usd}) + "\n")
    return {**result, "usd": usd, "audio": out.name, "log": LOGS / result["log"] if result.get("log") else None}


def silences(audio: pathlib.Path, said: list[list[float]]) -> list[float]:
    """The quiet a caller really hears after each thing they say, measured in the recording and not in our own log."""
    heard = subprocess.run(["ffmpeg", "-hide_banner", "-i", audio, "-af", "silencedetect=n=-38dB:d=0.35", "-f", "null", "-"], capture_output=True, text=True).stderr
    starts, ends = (list(map(float, re.findall(rf"silence_{edge}: (-?[\d.]+)", heard))) for edge in ("start", "end"))
    gaps = []
    for _, finished in said:
        after = [round(b - a, 1) for a, b in zip(starts, ends) if finished - 1.0 <= a <= finished + 0.4]
        gaps += after[-1:]
    return gaps


def report(name: str, r: dict) -> None:
    print(f"\n===== {name}: {r['seconds']} s, ${r['usd']:.3f} {r['problem']}")
    if (LOGS / r["audio"]).exists():
        print("  silence after each thing the caller said:", " ".join(f"{gap:.1f}" for gap in silences(LOGS / r["audio"], r.get("saidAt", []))), "s")
    if not r["log"]:
        return
    asked = None
    for e in map(json.loads, r["log"].read_text().splitlines()):
        kind = e["type"]
        if kind == "prompt" and e.get("last", True):
            print(f"{e['t']:6.1f} CALLER {e['voicePrompt']}")
        elif kind == "text" and e["token"].strip():
            print(f"{e['t']:6.1f} LINE   {e['token'].strip()}")
        elif kind == "interrupt":
            print(f"{e['t']:6.1f} CUT IN after hearing: ...{e['utteranceUntilInterrupt'][-60:]!r}")
        elif e.get("name") == "clientSpeaking" and e["value"] == "off":
            asked = e["t"]
        elif e.get("name") == "agentSpeaking" and e["value"] == "on" and asked is not None:
            print(f"{e['t']:6.1f}        ({e['t'] - asked:.1f} s after the caller stopped)")
            asked = None
        elif kind in ("end", "error", "closed"):
            print(f"{e['t']:6.1f} {kind} {e.get('description', '')}")


def main() -> None:
    options = argparse.ArgumentParser()
    options.add_argument("--only", nargs="*", default=list(SCENES))
    options.add_argument("--voice", default="Moira")
    options.add_argument("--echo", type=float, default=0.12)
    options.add_argument("--noise", type=float, default=0.004)
    options.add_argument("--max-usd", type=float, default=2.78)  # in total, over every run so far
    args = options.parse_args()
    load_dotenv(HERE / ".env")
    keys.load()
    os.environ["REHEARSAL"] = "1"
    LOGS.mkdir(exist_ok=True)
    client, app_sid = twilio()
    running: list[subprocess.Popen] = []
    try:
        url = ring.start(running)
        client.applications(app_sid).update(voice_url=f"{url}/voice", voice_method="POST")
        worst = spent() + 2 * USD_PER_MIN * len(args.only)  # no call runs past two minutes
        if worst > args.max_usd:
            sys.exit(f"Not started: ${spent():.2f} used, and this could take it to ${worst:.2f}. The limit is ${args.max_usd:.2f}.")
        with ThreadPoolExecutor(3) as three:
            calls = {name: three.submit(play, name, app_sid, args.voice, args.echo, args.noise) for name in args.only}
            for name, call in calls.items():
                report(name, call.result())
    finally:
        for process in reversed(running):
            process.terminate()
    print(f"\nTest calls so far: ${spent():.2f} at list price.")


if __name__ == "__main__":
    main()
