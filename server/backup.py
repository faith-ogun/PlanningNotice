"""What the line says when the AI model is too slow to answer: plain lines from the code, never silence.

On the third real call (26 Dec 2026) the model stalled on two questions, and the caller waited seven seconds each
time to hear "Sorry, I lost my train of thought". Everything here is instant.
"""

from __future__ import annotations

import re

# what a caller may say -> (how it is said back to them, how it goes in the letter)
WORRIES = [
    (r"\bnois\w*|\bhum(ming)?\b|\bloud\b|\bsleep\b", "the noise", "I am worried about noise, above all at night. I ask the council to set a strict limit on night-time noise."),
    (r"\blorr(y|ies)\b|\btrucks?\b|\btraffic\b|\bnarrow road\b", "the lorries", "I am worried about lorries on a narrow local road. I ask the council to require a traffic plan for the works."),
    (r"\bfootpaths?\b|\bwalk(ing)? (on|along|down)\b", "there being no footpath", "There is no footpath, and people walk along the road."),
    (r"\bdust\w*\b|\bdirt\b", "the dust", "I am worried about dust from the works. I ask the council to require that it is controlled."),
    (r"\b(value|worth|price)\b.*\b(house|home|place)\b|\b(house|home|place)\b.*\b(value|worth|price)\b", "the value of your home", "I am worried about the value of my home."),
    (r"\bshadows?\b|\bflicker\w*\b", "the shadow from the blades", "I am worried about shadow flicker from the blades. I ask the council to limit it at nearby homes."),
    (r"\b(birds?|bats?|wildlife|animals?|cattle|horses?)\b", "the animals and birds", "I am worried about the effect on animals and birds. I ask the council to look at this closely."),
    (r"\b(flood\w*|drain\w*|(the|our|my) (water|well|stream|river))\b", "the water", "I am worried about water and drainage. I ask the council to look at this closely."),
    (r"\b(view|look of it|eyesore|ugly)\b", "how it would look", "I am worried about how it would look from local homes. I ask the council to consider this."),
]
YES = re.compile(r"\b(yes|yeah|yep|ya|please|do|sure|ok|okay|go on|go ahead|work away|grand|i d like that|put that|write that)\b")
NO = re.compile(r"\b(no|nope|don t|not)\b")


def plain(text: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", text.lower()))


def worries_in(text: str) -> list[int]:
    said = plain(text)
    return [i for i, (pattern, _, _) in enumerate(WORRIES) if re.search(pattern, said)]


def joined(parts: list[str]) -> str:
    return parts[0] if len(parts) == 1 else ", ".join(parts[:-1]) + " and " + parts[-1]


class Backup:
    """Keeps its own short list of what the caller is worried about, so it can take over at any moment."""

    def __init__(self) -> None:
        self.worries: list[int] = []
        self.offered = False

    def listen(self, caller: str) -> None:
        self.worries += [i for i in worries_in(caller) if i not in self.worries]

    def letter(self) -> str:
        return " ".join(WORRIES[i][2] for i in sorted(self.worries))

    def reply(self, caller: str, has_letter: bool) -> tuple[str, list[str]]:
        """('letter', [the letter]) or ('lines', what to say)."""
        said, new = plain(caller), worries_in(caller)
        asked = re.search(r"\b(put|write|include|add|tell)\b.*\b(letter|that|it|them|council)\b", said)
        agreed = self.offered and YES.search(said) and not re.match(r"(no|nope|not)\b", said)
        if self.worries and (asked or agreed or has_letter and new):
            self.offered = False
            return "letter", [self.letter()]
        if new:
            self.offered = True
            return "lines", [f"I've noted {joined([WORRIES[i][1] for i in new])}.", "Will I put that in a letter to the council for you?"]
        if has_letter:
            return "lines", ["Your letter is safe with me.", "Would you change anything in it?"]
        self.offered = bool(self.worries)
        return "lines", ["I'm not certain about that one, so I won't guess.", "Is there anything about it you'd like the council to know?"]
