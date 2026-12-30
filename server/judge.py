"""The judges' page: ring my phone, talk in the browser, or ring the line yourself.

Anyone can open the page, so every way in goes through `Limits`. The limits are read from Twilio's own list of
today's calls: a restart cannot reset them, and no phone number is stored here.
"""

from __future__ import annotations

import asyncio
import math
import os
import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from twilio.base.exceptions import TwilioRestException
from twilio.jwt.access_token import AccessToken
from twilio.jwt.access_token.grants import VoiceGrant
from twilio.rest import Client

from feed import FEEDS, give_pin, open_feed

RELAY_PER_MIN = 0.07  # US dollars, ConversationRelay, read 26 Dec 2026
BROWSER_PER_MIN = 0.004
MAX_PER_MIN = 0.15  # a number that costs more than this to ring is refused
MAX_MINUTES = 4
router = APIRouter(prefix="/api/judge")


def setting(name: str, default: float) -> float:
    return float(os.environ.get(name) or default)


def client() -> Client:
    return Client(os.environ["TWILIO_ACCOUNT_SID"], os.environ["TWILIO_AUTH_TOKEN"])


def no(status: int, why: str) -> HTTPException:
    return HTTPException(status, why)


class Limits:
    """How much of today is left. Counts are rounded up, so they stop the line early and never late."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.read_at = 0.0
        self.calls: list = []
        self.placed: deque[tuple[float, str]] = deque()  # rung in the last minute, before Twilio lists them
        self.balance = 0.0
        self.visitors: dict[str, deque[float]] = defaultdict(deque)

    def refresh(self) -> None:
        if time.monotonic() - self.read_at < 10 and self.read_at:
            return
        twilio = client()
        midnight = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
        self.calls = twilio.calls.list(start_time_after=midnight, limit=500)
        self.balance = float(twilio.balance.fetch().balance)
        self.read_at = time.monotonic()
        while self.placed and time.monotonic() - self.placed[0][0] > 60:
            self.placed.popleft()

    @staticmethod
    def cost(call) -> float:
        going = call.status in ("queued", "initiated", "ringing", "in-progress")
        minutes = MAX_MINUTES if going else math.ceil(int(call.duration or 0) / 60)
        ends = f"{call._from} {call.to}"
        phone = BROWSER_PER_MIN if "client:" in ends else 0.014 if str(call.to).startswith("+1") else MAX_PER_MIN
        return minutes * (RELAY_PER_MIN + phone)

    def spent(self) -> float:
        listed = {str(c.to) for c in self.calls}
        unlisted = sum(MAX_MINUTES * (RELAY_PER_MIN + MAX_PER_MIN) for _, to in self.placed if to not in listed)
        return sum(map(self.cost, self.calls)) + unlisted

    def closed(self) -> str:
        """Why nobody can call just now, or an empty string."""
        if os.environ.get("JUDGE_OPEN", "1") != "1":
            return "The test line is closed at the moment."
        self.refresh()
        if self.balance < setting("BALANCE_FLOOR", 5):
            return "The test line has used up its calling credit."
        if self.spent() >= setting("JUDGE_USD_PER_DAY", 4):
            return "The test line has had all the calls it can take today. It opens again at midnight, UTC."
        if sum(c.status == "in-progress" for c in self.calls) >= setting("CALLS_AT_ONCE", 4):
            return "The line is busy with other calls. Try again in a minute or two."
        return ""

    def visit(self, who: str) -> None:
        seen = self.visitors[who]
        while seen and time.monotonic() - seen[0] > 3600:
            seen.popleft()
        if len(seen) >= setting("TRIES_PER_HOUR", 8):
            raise no(429, "That's a lot of tries from one place. Give it an hour.")
        seen.append(time.monotonic())

    def number(self, phone: str) -> None:
        same = [c for c in self.calls if str(c.to) == phone]
        waiting = sum(to == phone for _, to in self.placed)
        if any(c.status in ("queued", "initiated", "ringing", "in-progress") for c in same) or waiting and not same:
            raise no(409, "It's already ringing that phone.")
        if max(len(same), waiting) >= setting("CALLS_PER_NUMBER", 3):
            raise no(429, "That phone has had its 3 calls for today. You can still talk in the browser.")


LIMITS = Limits()


def visitor(request: Request) -> str:
    return request.headers.get("fastly-client-ip") or (request.headers.get("x-forwarded-for") or "").split(",")[0].strip() or (request.client.host if request.client else "")


def from_our_page(request: Request) -> None:
    ours = os.environ.get("SITE_URLS", "https://planningnotice.web.app,http://localhost:5173").split(",")
    if request.headers.get("origin") not in ours:
        raise no(403, "This only works from the PlanningNotice website.")


def public_url() -> str:
    return os.environ.get("PUBLIC_URL", "").rstrip("/")


def check_phone(typed: str) -> str:
    """The number in full form, if it is real, in a country this line can ring, and cheap enough."""
    kept = "+" + "".join(c for c in typed if c.isdigit())
    if not typed.strip().startswith("+") or not 9 <= len(kept) <= 16:
        raise no(422, "Write the number with its country code, like +353 87 123 4567.")
    if kept.startswith("+1"):  # since 3 Aug 2026 Twilio lets only registered businesses ring +1 numbers from abroad (error 21216)
        raise no(422, "It can't ring US or Canadian phones. Ring it instead: it's a US number, and you'll still see the call here.")
    twilio = client()
    found = twilio.lookups.v2.phone_numbers(kept).fetch()  # the basic lookup is free
    if not found.valid:
        raise no(422, "That doesn't look like a working phone number. Check it and try again.")
    if found.phone_number == os.environ["TWILIO_NUMBER"]:
        raise no(422, "It can't ring that number.")
    allowed = os.environ.get("JUDGE_COUNTRIES", "GB,IE,AU,DE,FR,IN,BR,IL,JP").split(",")
    price = twilio.pricing.v2.voice.numbers(found.phone_number).fetch(origination_number=os.environ["TWILIO_NUMBER"])
    dearest = max((float(p["current_price"]) for p in price.outbound_call_prices), default=99)
    if found.country_code not in allowed or dearest > MAX_PER_MIN:
        raise no(422, "It can't ring phones there yet. Talk to it in the browser instead: it's the same call.")
    return found.phone_number


class Ring(BaseModel):
    phone: str = Field(max_length=30)
    mine: bool = False  # "this is my own phone, and it's fine to ring it now"


@router.get("/status")
def status() -> dict:
    try:
        why = LIMITS.closed()
    except TwilioRestException:
        why = "The test line can't be reached just now. Try again in a minute."
    return {"open": not why, "why": why, "dial_in": os.environ.get("DIAL_IN", ""), "minutes": MAX_MINUTES}


@router.post("/ring")
def ring(body: Ring, request: Request) -> dict:
    from_our_page(request)
    if not body.mine:
        raise no(422, "Tick the box to say it's your own phone.")
    LIMITS.visit(visitor(request))
    try:
        with LIMITS.lock:  # one at a time, so two clicks can't both slip under a limit
            if why := LIMITS.closed():
                raise no(503, why)
            phone = check_phone(body.phone)
            LIMITS.number(phone)
            feed = open_feed("phone")
            client().calls.create(
                to=phone,
                from_=os.environ["TWILIO_NUMBER"],
                url=f"{public_url()}/voice?watch={feed.id}",
                status_callback=f"{public_url()}/status?watch={feed.id}",
                status_callback_event=["ringing", "answered", "completed"],
                time_limit=MAX_MINUTES * 60 + 20,
                timeout=22,  # stops before most voicemail picks up
            )
            LIMITS.placed.append((time.monotonic(), phone))
            LIMITS.read_at = 0
    except TwilioRestException as error:
        raise no(502, "Twilio couldn't place that call. Try the browser instead.") from error
    return {"watch": feed.id, "code_word": feed.code_word}


@router.post("/browser")
def browser(request: Request) -> dict:
    from_our_page(request)
    LIMITS.visit(visitor(request))
    try:
        with LIMITS.lock:
            if why := LIMITS.closed():
                raise no(503, why)
    except TwilioRestException as error:
        raise no(502, "The test line can't be reached just now. Try again in a minute.") from error
    feed = open_feed("browser")
    token = AccessToken(os.environ["TWILIO_ACCOUNT_SID"], os.environ["TWILIO_API_KEY"], os.environ["TWILIO_API_SECRET"], identity="judge", ttl=120)
    token.add_grant(VoiceGrant(outgoing_application_sid=os.environ["TWIML_APP_SID"]))
    return {"watch": feed.id, "code_word": feed.code_word, "token": token.to_jwt()}


@router.post("/dial")
def dial(request: Request) -> dict:
    """For someone who will ring the line: four numbers to key in, so this page can follow their call."""
    from_our_page(request)
    LIMITS.visit(visitor(request))
    feed = open_feed("dialled in")
    give_pin(feed)
    return {"watch": feed.id, "pin": feed.pin}


@router.get("/watch/{feed_id}")
async def watch(feed_id: str, after: int = 0) -> dict:
    """Answers as soon as there is something new, or after 20 seconds with nothing."""
    feed = FEEDS.get(feed_id)
    if not feed:
        raise no(404, "That call is over.")
    end = time.monotonic() + 20
    while len(feed.events) <= after and not feed.over and time.monotonic() < end:
        await asyncio.sleep(0.08)
    return {"events": feed.events[after:], "next": len(feed.events), "over": feed.over}
