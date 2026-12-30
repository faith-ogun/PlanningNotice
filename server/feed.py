"""What a judge sees on the page while the call goes on: each sentence as it is spoken, and the letter as it is written.

A feed is kept in memory for half an hour and never holds a phone number.
"""

from __future__ import annotations

import re
import secrets
import time

from backup import plain
from register import Application

KEPT_FOR = 30 * 60  # seconds
CODE_WORDS = ["heather", "curlew", "hawthorn", "foxglove", "bog cotton", "lapwing", "bramble", "kestrel"]


def shown_facts(app: Application) -> list[tuple[str, dict]]:
    """(what to listen for in the spoken line, what to show with the field it came from)."""
    source = "DevelopmentDescription"
    found = []
    if app.tip_height_m:
        found.append((rf"\b{round(app.tip_height_m)} metres\b", {"label": "Tip height", "value": f"{app.tip_height_m} m", "source": source}))
    if app.cable_m and app.cable_road:
        found.append((rf"\b{app.cable_m} metres\b", {"label": "Cable in the road", "value": f"about {app.cable_m} m, under the {app.cable_road}", "source": source}))
    if app.entrance_road:
        found.append((r"\bnew entrance\b", {"label": "New entrance", "value": f"off the {app.entrance_road}", "source": source}))
    if app.distance_km is not None:
        found.append((r"\bkilometres from your home\b", {"label": "Distance", "value": f"{app.distance_km:.1f} km in a straight line", "source": "map position"}))
    found.append((r"\bcouncil's record (yet|doesn't say)\b|\brecord yet\b", {"label": "Not on the record", "value": "it says so and does not guess", "source": "checked before it speaks"}))
    found.append((r"\b(twenty|20) euro\b", {"label": "Fee", "value": "€20, paid to the council on its own page", "source": "fixed by the code"}))
    return found


class Feed:
    def __init__(self, how: str) -> None:
        self.id = secrets.token_urlsafe(18)
        self.how = how
        self.code_word = secrets.choice(CODE_WORDS)
        self.pin = ""  # keyed in by someone who rings the line, so their page can follow the call
        self.made = time.monotonic()
        self.connected: float | None = None
        self.over = False
        self.events: list[dict] = []
        self.waiting: list[str] = []  # sentences sent to Twilio and not yet being spoken
        self.playing = False
        self.line = ""  # the sentence being spoken now
        self.letter = ""
        self.facts: list[tuple[str, dict]] = []

    def emit(self, kind: str, **more) -> None:
        at = round(time.monotonic() - self.connected, 1) if self.connected else 0
        self.events.append({"kind": kind, "at": at, **more})

    def status(self, status: str, note: str = "") -> None:
        if self.over:
            return
        if status == "connected":
            if self.connected:
                return
            self.connected = time.monotonic()
        self.over = status == "ended"
        self.emit("status", status=status, note=note)

    # the line's own sentences appear one at a time, as they are spoken
    def says(self, text: str) -> None:
        self.waiting += [s for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s]
        if not self.playing:
            self.next()

    def spoken(self, words: str) -> None:
        """Twilio says these words have been played. Only the end of the sentence brings on the next one."""
        if plain(words) and plain(self.line).endswith(plain(words)) or plain(words).endswith(plain(self.line)):
            self.next()

    def next(self) -> None:
        self.playing = bool(self.waiting)
        if self.waiting:
            line = self.line = self.waiting.pop(0)
            self.emit("say", who="agent", text=line)
            for pattern, fact in list(self.facts):
                if re.search(pattern, line, re.I):
                    self.facts.remove((pattern, fact))
                    self.emit("fact", **fact)

    def cut_in(self, heard: str) -> None:
        self.waiting, self.playing = [], False
        if len(heard.split()) >= 4:
            self.emit("interrupt", heard=" ".join(heard.split()[-7:]))

    def hears(self, text: str, last: bool) -> None:
        while last and self.waiting:  # no one cut in, so these were spoken to the end
            self.next()
        if last:
            self.playing = False
        self.emit("say" if last else "hearing", who="resident", text=text)

    def writes(self, letter: str) -> None:
        if letter and letter != self.letter:
            self.letter = letter
            self.emit("letter", text=letter)


FEEDS: dict[str, Feed] = {}


def with_pin(pin: str) -> Feed | None:
    """The page waiting for a call with these numbers. Each set of numbers works once."""
    return next((f for f in FEEDS.values() if f.pin and f.pin == pin and not f.connected and time.monotonic() - f.made < KEPT_FOR), None)


def give_pin(feed: Feed) -> None:
    while not feed.pin or sum(f.pin == feed.pin for f in FEEDS.values()) > 1:
        feed.pin = f"{secrets.randbelow(9000) + 1000}"


def open_feed(how: str) -> Feed:
    for old in [k for k, f in FEEDS.items() if time.monotonic() - f.made > KEPT_FOR]:
        del FEEDS[old]
    feed = Feed(how)
    FEEDS[feed.id] = feed
    return feed
