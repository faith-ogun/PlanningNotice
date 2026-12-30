"""The first test call: no AI model, only lines built from the council's record.

It exists to test what a phone call lives or dies on: being cut off, being waited for, and
knowing which facts the caller actually heard.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from backup import NO, OFFER, WORRIES, YES, joined, worries_in
from register import Application, spoken_digits, unsupported_numbers


def words(text: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", text.lower()))


def greeting(code_word: str) -> str:
    return (
        "Hello, it's Planning Notice, the automated planning line you signed up for. "
        f"Your code word is {code_word}. Have you a minute?"
    )


def asked_for_greeting(code_word: str) -> str:
    """For a judge who asked for the call on the website. Anyone rung by mistake hears why, in the first sentence."""
    return f"Hello, it's Planning Notice, an automated planning line. You asked for this call on our website, and your code word is {code_word}. Have you a minute?"


def rang_us_greeting() -> str:
    return "Hello, this is Planning Notice, an automated planning line. If you have our website open, key in the four numbers you see there. I'll talk to you as if you lived near Knockcroghery, in Roscommon. Have you a minute?"


# Faith's phone was on Do Not Disturb (30 Dec 2026), so her voicemail answered and the line talked to it.
VOICEMAIL = re.compile(
    r"\b(leave|record) (a|your|me a) (short )?message\b|\bafter the (tone|beep)\b|\bvoice ?mail\b|\bmailbox\b|\bthe person you (are|re) (calling|trying)\b"
    r"|\b(can t|cannot|unable to) (take|come to|answer) (your|the|my) (call|phone)\b|\b(customer|number|person) .*\b(not available|unavailable|switched off)\b"
)
NEAR = (
    r"\bhow (near|close|far)\b"
    r"|\b(near|beside|behind|in front of|close to|by|next to|right by|across from|at the back of|on top of) (me|us|my|our)\b"
)


def news(app: Application) -> list[str]:
    """What the line has to tell, one fact to a sentence."""
    lines = ["There's a wind turbine planned near you." if app.is_turbine else "There's a planning application near you."]
    if app.tip_height_m:
        lines.append(f"It would be {round(app.tip_height_m)} metres to the tip of the blade.")
    if app.cable_m and app.cable_road:
        lines.append(f"They'd also lay about {app.cable_m} metres of cable under the {spoken_digits(app.cable_road)}.")
    if app.entrance_road:
        lines.append(f"And there'd be a new entrance off the {spoken_digits(app.entrance_road)}.")
    lines.append("You can write to the council about it. Is there anything you'd like to ask me?")
    return lines


@dataclass
class Call:
    app: Application
    code_word: str = "heather"
    told: bool = False
    saying: list[str] = field(default_factory=list)  # the sentences now being spoken
    unheard: list[str] = field(default_factory=list)  # facts cut off before the caller heard them
    cut: list[str] = field(default_factory=list)  # what was still to be said when the line was cut off
    cut_after: str = ""  # the words that had been spoken by then
    asked_to_go: bool = False
    offered_rest: bool = False
    has_letter: bool = False  # these two are kept up to date by brain.by_code
    letter_cut: bool = False  # they cut in while it was being read, so it is offered again
    offered_letter: bool = False
    voicemail: bool = False
    letter_due: bool = False  # they have just said yes to a letter, or asked for a change to it
    finished: bool = False

    def say(self, lines: list[str]) -> list[str]:
        for line in lines:
            wrong = unsupported_numbers(line, self.app)
            if wrong:
                raise ValueError(f"not in the council's record: {wrong} in {line!r}")
        self.saying = lines
        return lines

    def interrupted(self, heard: str) -> None:
        """Keep every sentence the caller did not hear to the end."""
        heard_words = words(heard)
        if not heard_words and self.told and self.saying == news(self.app):
            # "Yep." and then "Work away": the caller hadn't finished, and none of the news was spoken.
            self.told, self.saying, self.unheard = False, [], []
            return
        self.cut_after = heard_words
        self.cut = next((self.saying[i:] for i, s in enumerate(self.saying) if words(s) not in heard_words), [])
        missed = [s for s in self.saying if words(s) not in heard_words]
        facts = set(news(self.app)[:-1])
        self.unheard = [s for s in missed if s in facts] + [s for s in self.unheard if s not in missed]
        self.saying = []

    def is_echo(self, caller: str) -> bool:
        """On speakerphone the line can hear its own voice and cut itself off (first real call, 26 Dec 2026).

        The last word is ignored because an echo is usually clipped: 'There's a wind turn.' for 'turbine'.
        A question is never an echo: a caller may well repeat 'A wind turbine?'
        """
        spoken = words(caller).split()
        return bool(self.cut) and "?" not in caller and len(spoken) >= 3 and " ".join(spoken[:-1]) in self.cut_after

    def without_echo(self, caller: str) -> str:
        """Drop a sentence that is the line's own voice coming back: 'Wind turbine plans near you.'"""
        spoken = {w[:4] for w in self.cut_after.split()}  # 'plans' for 'planned'
        kept = []
        for sentence in re.findall(r"[^.?!]+[.?!]*", caller):
            its = words(sentence).split()
            echo = len(its) >= (5 if "?" in sentence else 3) and sum(w[:4] in spoken for w in its) >= 0.75 * len(its)
            if not echo:
                kept.append(sentence.strip())
        return " ".join(kept) or caller

    def reply(self, caller: str) -> list[str] | None:
        """What the code says by itself, or None when the question is for the AI model."""
        if self.is_echo(caller):
            facts = set(news(self.app))
            self.unheard = [s for s in self.unheard if s not in self.cut or s not in facts]
            lines, self.cut = self.cut, []
            return self.say(lines)
        caller = self.without_echo(caller)
        self.cut = []
        said = words(caller)
        has = lambda *options: any(re.search(rf"\b{o}\b", said) for o in options)
        if not self.told and VOICEMAIL.search(said):
            self.voicemail = self.finished = True
            return self.say([])
        if has("go away", "leave me alone", "not interested", "stop (calling|ringing)", "don t (call|ring)( me)?( again)?"):
            # 'Work away' and 'go ahead' can be misheard as 'go away' (26 Dec 2026), so it checks once before it goes.
            if has("go away") and not self.told and not self.asked_to_go:
                self.asked_to_go = True
                return self.say(["Will I leave you be, or will I go on?"])
            self.finished = True
            return self.say(["No bother at all, I'll leave you be. Goodbye."])
        if self.asked_to_go:
            self.asked_to_go = False
            if has("leave", "no", "busy", "later") and not has("go on", "go ahead", "work away", "carry on", "tell me", "don t go"):
                self.finished = True
                return self.say(["No bother at all, I'll leave you be. Goodbye."])
        if has("goodbye", "bye", "hang up", "stop calling", "not now", "no thanks", "that s all", "nothing else"):
            self.finished = True
            return self.say(["No bother at all. Mind yourself. Goodbye."])
        if re.search(r"(\d[ -]?){12,}", caller) or has("card number", "credit card", "visa", "mastercard"):
            return self.say(["Keep your card safe, you won't need it with me. Any fee is paid to the council, on their own page."])
        if self.letter_due:  # before the rest of the news: "Yes. Do that." is a yes to the letter
            self.offered_rest = False
            return None
        if self.told and self.unheard and not self.offered_rest and YES.search(said) and "?" not in caller and len(said.split()) <= 6 and not worries_in(caller):
            self.offered_rest = True  # cut in, then "go on": they want the rest of the news
        if self.offered_rest:
            self.offered_rest = False
            if YES.search(said) and not NO.search(said) and not worries_in(caller):
                rest, self.unheard = self.unheard, []
                return self.say([*rest, "Is there anything you'd like to ask me?"])
        if not self.told:
            self.told = True
            return self.say(news(self.app))
        if has("say that again", "repeat that", "repeat it", "pardon", "tell me again"):
            self.unheard = []
            return self.say(news(self.app))
        if re.match(r"(ah |oh |well |no |i think )*(that s |that is |it s )?(all )?(thanks|thank you|lovely|grand|perfect|great|brilliant|fine|good)\b", said) and len(said.split()) <= 6 and "?" not in caller and not worries_in(caller) and not has("yes", "but", "and", "put", "write", "do"):
            return self.say(["That's your letter done, so." if self.has_letter else "You're welcome.", "Is there anything else you'd like to ask me?"])
        if worry := self.worry(caller, said):
            return self.say(worry)
        answer = self.known_answer(said, question="?" in caller)
        return self.say(answer + self.catch_up()) if answer else None

    def worry(self, caller: str, said: str) -> list[str]:
        """The heart of the call, so it never waits for the AI: a worry is taken down and a letter is offered."""
        where = [self.distance()] if self.app.distance_km is not None and re.search(NEAR, said) else []
        their = joined([WORRIES[i][1] for i in worries_in(caller)]) if worries_in(caller) else ""
        if not their or self.has_letter or re.search(r"\b(put|write|include|add|tell)\b", said):
            return []
        if re.search(r"\bwhat (do|can|should|will) (i|we) do\b|\bwho (do|would|can|should) (i|we) (complain|talk|write|go)\b", said):
            return [*where, f"You can write to the council about {their}.", OFFER]
        if "?" in caller or re.match(r"(how|will|would|does|do|is|are|can|could|what|when|where|why|who)\b", said):
            return []  # a question about it is for the AI
        return [*where, f"I hear you about {their}.", OFFER]

    def distance(self) -> str:
        return f"It's about {self.app.distance_km:.1f} kilometres from your home, in a straight line."

    def known_answer(self, said: str, question: bool) -> list[str]:
        """Questions the code answers by itself: instant, and never left to the AI model."""
        app, asks = self.app, lambda pattern: re.search(pattern, said)
        if app.distance_km is not None and asks(NEAR) and not worries_in(said):
            return [self.distance()]
        if question and asks(r"\b(dig|digging|cable|cables|trench|entrance)\b"):
            lines = []
            if app.cable_m and app.cable_road:
                lines.append(f"About {app.cable_m} metres of cable would go under the {spoken_digits(app.cable_road)}.")
            if app.entrance_road:
                lines.append(f"And there'd be a new entrance off the {spoken_digits(app.entrance_road)}.")
            self.unheard = [s for s in self.unheard if "cable" not in s and "entrance" not in s]
            return lines
        if asks(r"\b(deadline|closing date|closes?)\b|\bhow long (have|do) i\b|\bwhen (do|does|is|must|should) .*\b(letter|write|in by)\b"):
            return ["There's no closing date on the council's record yet, so I won't guess one."]
        if asks(r"\b(cost|costs|charge|fee)\b|\bhow much\b.*\b(it|this|letter)\b|\bdo i (have to )?pay\b") and not asks(r"\b(house|home|value|worth)\b"):
            return ["Not with me. The council charges twenty euro to take a letter in, and that's paid on their own page."]
        if asks(r"\bwho (do|would|can|should) (i|we) (complain|talk|write|go)\b"):
            return [f"You'd write to {app.council}, and I can help you with that."]
        if asks(r"\bif (i|we) (say no|object|don t want|refuse)\b|\b(way|how) (to|do i|can i|would i) stop (it|this|them)\b|\bcan (i|we) stop (it|this|them)\b"):
            return ["You can't refuse it yourself, but the council has to consider what you write before it decides."]
        if asks(r"\bwhen (will|would|do|are|is) (they|it|the work|the building)\b.*\b(start|begin|build|building)\b") and not re.search(r"commenc|start|begin", app.description, re.I):
            return ["The council's record doesn't say when they'd start, so I won't guess."]
        if asks(r"\bnatura\b") and asks(r"\b(what|mean|means|explain)\b"):
            return ["That's a report on how the plan might affect protected nature sites."]
        if asks(r"\bwho (decides|makes the decision|has the (final |last )?say)\b"):
            return [f"{app.council} decides it, and it has to consider the letters people send in."]
        if asks(r"\bwho (is|are) (this|you|calling)\b|\bwho s (this|calling)\b|\bare you (a )?(real|robot|person|human|machine|the council)\b|\bis this (a )?(scam|real)\b"):
            return ["I'm Planning Notice, an automated line. I'm not the council. I read you what's on their record."]
        return []

    def catch_up(self) -> list[str]:
        if not self.unheard:
            return ["What else would you like to know?"]
        self.offered_rest = True
        return ["There's a bit more to tell you about it. Will I go on?"]
