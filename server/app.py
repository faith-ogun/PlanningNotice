"""The call server: Twilio rings, ConversationRelay hears and speaks, this decides what is said."""

from __future__ import annotations

import json
import os
import pathlib
import time
from xml.sax.saxutils import quoteattr

from dotenv import load_dotenv
from fastapi import FastAPI, Request, Response, WebSocket, WebSocketDisconnect
from twilio.request_validator import RequestValidator

import register
from conversation import Call, greeting

HERE = pathlib.Path(__file__).resolve().parent
load_dotenv(HERE / ".env")
LOGS = HERE / "logs"

COUNCIL = os.environ.get("DEMO_COUNCIL", "Roscommon County Council")
NUMBER = os.environ.get("DEMO_NUMBER", "2660613")
CODE_WORD = os.environ.get("DEMO_CODE_WORD", "heather")
# Voices to compare on the test calls. "irish" is not in Twilio's default table, so the first call uses "british".
VOICES = {
    "british": {"language": "en-GB"},
    "irish": {"language": "en-GB", "ttsLanguage": "en-IE", "ttsProvider": "Amazon", "voice": "Niamh-Neural"},
}

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


def public_url() -> str:
    return os.environ.get("PUBLIC_URL", "").rstrip("/")


def from_twilio(url: str, params: dict, signature: str | None) -> bool:
    token = os.environ.get("TWILIO_AUTH_TOKEN", "")
    return bool(token and signature) and RequestValidator(token).validate(url, params, signature)


@app.get("/health")
def health() -> dict:
    return {"ok": True}


@app.post("/voice")
async def voice(request: Request) -> Response:
    form = dict(await request.form())
    if not from_twilio(f"{public_url()}/voice", form, request.headers.get("X-Twilio-Signature")):
        return Response(status_code=403)
    attributes = {
        "url": public_url().replace("https://", "wss://") + "/relay",
        "welcomeGreeting": greeting(CODE_WORD),
        "interruptible": "any",
        "dtmfDetection": "true",
        "turnDetection": "true",  # wait while the caller pauses to think
        "events": "speaker-events tokens-played",
        **VOICES[os.environ.get("VOICE", "british")],
    }
    relay = " ".join(f"{k}={quoteattr(v)}" for k, v in attributes.items())
    xml = f'<?xml version="1.0" encoding="UTF-8"?><Response><Connect><ConversationRelay {relay}/></Connect></Response>'
    return Response(xml, media_type="text/xml")


class Log:
    """One line per event with the seconds since pick-up. Phone numbers and account details are never written."""

    PRIVATE = {"from", "to", "forwardedFrom", "callerName", "accountSid", "customParameters", "sessionId", "parentCallSid"}

    def __init__(self) -> None:
        LOGS.mkdir(exist_ok=True)
        self.start = time.monotonic()
        self.path = LOGS / time.strftime("call-%Y%m%d-%H%M%S.jsonl")

    def __call__(self, way: str, message: dict) -> None:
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
    call = Call(register.fetch(COUNCIL, NUMBER), CODE_WORD)
    call.saying = [greeting(CODE_WORD)]

    async def send(message: dict) -> None:
        log("out", message)
        await ws.send_text(json.dumps(message))

    try:
        while True:
            message = json.loads(await ws.receive_text())
            log("in", message)
            kind = message.get("type")
            if kind == "interrupt":
                call.interrupted(message.get("utteranceUntilInterrupt", ""))
            elif (kind == "prompt" and message.get("last", True)) or kind == "dtmf":
                heard = "say that again" if kind == "dtmf" else message.get("voicePrompt", "")
                lines = call.reply(heard)
                for i, line in enumerate(lines):
                    await send({"type": "text", "token": line + " ", "last": i == len(lines) - 1})
                if call.finished:
                    await send({"type": "end"})
    except WebSocketDisconnect:
        log("in", {"type": "closed"})
