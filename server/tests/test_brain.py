import asyncio
import json
import pathlib

import httpx
import pytest

import brain as brain_module
import spend
from brain import UNSURE, Brain, checked
from conversation import Call
from register import parse

FEATURE = json.loads((pathlib.Path(__file__).parent / "roscommon_2660613.json").read_text())["features"][0]
APP = parse(FEATURE["attributes"], FEATURE["geometry"], (53.584, -8.152))


@pytest.fixture(autouse=True)
def own_spend_file(monkeypatch, tmp_path):
    monkeypatch.setattr(spend, "FILE", tmp_path / "spend.jsonl")


def answers(monkeypatch, *pieces) -> tuple[Brain, list[str]]:
    async def stream(self):
        for piece in pieces:
            yield piece

    monkeypatch.setattr(Brain, "stream", stream)
    b = Brain(APP)

    async def collect():
        return [line async for line in b.answer()]

    return b, asyncio.run(collect())


def test_the_distance_is_measured():
    assert round(APP.distance_km, 2) == 1.07


@pytest.mark.parametrize(
    "said",
    [
        "Sure you can barely hear a peep out of it at that distance!",  # gemini-3.5-flash-lite, 26 Dec 2026
        "It is about a ten or fifteen-minute walk.",  # gemini-4-hydrogen, 26 Dec 2026
        "You won't hear it from there.",
        "Don't worry about it.",
        "It is perfectly safe.",
        "The council will certainly refuse it.",
        "It would be two hundred metres tall.",
        "It is 3 kilometres away.",
    ],
)
def test_things_a_model_made_up_are_not_spoken(said):
    assert checked(said, APP) == UNSURE


@pytest.mark.parametrize("said", ["It's about 1.1 kilometres from your home.", "The council charges twenty euro.", "It would run for thirty-five years.", "What worries you about the noise?"])
def test_true_things_are_spoken(said):
    assert checked(said, APP) == said


def test_sentences_are_checked_one_by_one(monkeypatch):
    _, lines = answers(monkeypatch, ("text", "It's about 1.1 kilo"), ("text", "metres from your home. That's a fifteen-minute walk. "), ("text", "Will I put that to the council?"))
    assert lines == ["It's about 1.1 kilometres from your home.", UNSURE, "Will I put that to the council?"]


def test_a_letter_is_read_back_without_made_up_figures(monkeypatch):
    b, lines = answers(monkeypatch, ("letter", "I ask the council to limit noise at night. My home would lose 40 percent of its value. I worry about lorries on the L7135."))
    assert lines[0].startswith("Here it is") and lines[-1] == "Would you change anything?"
    assert "40" not in b.letter and "lorries" in b.letter


def test_it_stops_at_the_cap(monkeypatch):
    monkeypatch.setenv("MAX_EUR_PER_CALL", "0.01")
    b = Brain(APP)
    b.project = "p"
    assert b.ready
    b.meter.add("gemini-4-hydrogen", {"promptTokenCount": 10_000})
    assert not b.ready


def test_a_model_without_a_known_price_is_charged_at_the_dearest():
    use = {"promptTokenCount": 1000, "candidatesTokenCount": 100}
    assert spend.cost("something-new", use) > spend.cost("gemini-4-hydrogen", use)


@pytest.mark.parametrize("caller", ["And lorries coming down that narrow road.", "It'll take the value off the house.", "When would they start building?", "My husband has a bad chest and I'm afraid of the dust from the digging."])
def test_open_questions_and_worries_go_to_the_model(caller):
    assert Call(APP, told=True).reply(caller) is None


@pytest.mark.parametrize("caller, answer", [("Does it cost anything?", "twenty euro"), ("When does it close?", "won't guess"), ("Hold on, is that our road they're digging up?", "L 7 1 3 5"), ("Are you a real person?", "automated line"), ("Is that right by my house?", "1.1 kilometres"), ("Okay. Well, it's, like, right by my house.", "1.1 kilometres")])
def test_the_code_answers_what_must_not_be_wrong(caller, answer):
    assert answer in " ".join(Call(APP, told=True).reply(caller))


def test_a_decimal_is_not_cut_in_half(monkeypatch):
    b, _ = answers(monkeypatch, ("letter", "I live 1.1 kilometres from it. I ask for a limit on night noise."))
    assert b.letter == "I live 1.1 kilometres from it. I ask for a limit on night noise."


def test_nobody_is_made_to_object(monkeypatch):
    letter = "I am writing to object to this development because of the noise at night."
    b, _ = answers(monkeypatch, ("letter", letter))  # gemini-3.5-flash-lite, 26 Dec 2026
    assert "object" not in b.letter and "worried about the noise" in b.letter


def sse(*chunks) -> str:
    return "".join(f"data: {json.dumps(c)}\n\n" for c in chunks)


def part(**kinds) -> dict:
    return {"candidates": [{"content": {"parts": [kinds]}}]}


def ask(monkeypatch, handler, caller="") -> tuple[Brain, list[str]]:
    monkeypatch.setattr(brain_module.Token, "get", classmethod(lambda cls: "t"))
    b = Brain(APP)
    b.project = "p"
    b.heard("user", "I'm worried about the noise. Put it in a letter.")

    async def go():
        b.http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        lines = [line async for line in b.answer(caller)]
        return lines, b.meter.calls, b.meter.spent  # read straight after the answer, not later

    lines, *counted = asyncio.run(go())
    return counted, lines


def test_a_letter_is_counted_before_the_call_goes_on(monkeypatch):
    letter = part(functionCall={"name": "write_letter", "args": {"letter": "I ask for a limit on night noise."}})
    end = {"usageMetadata": {"promptTokenCount": 2000, "candidatesTokenCount": 40}}
    (calls, spent), lines = ask(monkeypatch, lambda r: httpx.Response(200, text=sse(letter, end)))
    assert calls == 1 and spent == pytest.approx(2000 * 1.365e-6 + 40 * 6.829e-6)
    assert "I ask for a limit on night noise." in lines


def test_a_stall_is_tried_once_more_and_both_are_charged(monkeypatch):
    tries = []

    def handler(request):
        tries.append(1)
        if len(tries) == 1:
            raise httpx.ReadTimeout("stalled")
        return httpx.Response(200, text=sse(part(text="The record doesn't say. "), {"usageMetadata": {"promptTokenCount": 100}}))

    (calls, spent), lines = ask(monkeypatch, handler)
    assert lines == ["The record doesn't say."] and calls == 2 and spent > 0.001


def test_a_failed_model_still_ends_in_a_letter(monkeypatch):
    def handler(request):
        raise httpx.ReadTimeout("stalled")

    _, lines = ask(monkeypatch, handler, "I'm worried about the noise. Put it in a letter.")
    assert lines[0].startswith("Here it is") and any("night-time noise" in line for line in lines)


def test_health_never_reaches_the_letter(monkeypatch):
    letter = "I am worried about the dust, as my husband has a bad chest. I ask for dust to be controlled during the works."
    async def stream(self):
        yield "letter", letter

    monkeypatch.setattr(Brain, "stream", stream)
    b = Brain(APP)
    b.heard("user", "My husband has a bad chest and I'm afraid of the dust. Write that down for me.")

    async def go():
        return [line async for line in b.answer()]

    lines = asyncio.run(go())
    assert "chest" not in b.letter and "dust to be controlled" in b.letter
    assert "form doesn't allow health details" in lines[0]
    assert "health" not in " ".join(asyncio.run(go()))  # said once, not every time


@pytest.mark.parametrize("fine", ["I ask for a limit on noise at night.", "The road is narrow and has no footpath.", "I am worried about the heart of the village."])
def test_ordinary_worries_stay_in(fine):
    assert not brain_module.HEALTH.search(fine)


class Clock:
    """Short waits for the tests, in the same order as the real ones."""

    SECOND_TRY_AFTER, HOLD_AFTER, GIVE_UP_AFTER = 0.05, 0.20, 0.40


@pytest.fixture
def quick(monkeypatch):
    for name in ("SECOND_TRY_AFTER", "HOLD_AFTER", "GIVE_UP_AFTER"):
        monkeypatch.setattr(brain_module, name, getattr(Clock, name))


def slow_model(monkeypatch, *delays):
    """Each try starts to answer after its own delay; None never answers."""
    tries = []

    async def stream(self):
        delay, name = delays[min(len(tries), len(delays) - 1)], ["first", "second"][min(len(tries), 1)]
        tries.append(delay)
        await asyncio.sleep(3600 if delay is None else delay)
        yield "text", f"This is the {name} try. "

    monkeypatch.setattr(Brain, "stream", stream)
    return tries


def timed(b, caller):
    async def go():
        start, out = asyncio.get_running_loop().time(), []
        async for line in b.answer(caller):
            out.append((asyncio.get_running_loop().time() - start, line))
        return out

    return asyncio.run(go())


def test_a_hanging_model_never_means_silence(monkeypatch, quick):
    slow_model(monkeypatch, None)
    out = timed(Brain(APP), "Will it frighten the cattle?")
    assert out[0][1] in brain_module.HOLDING and out[0][0] < 0.30  # something is said almost at once
    assert out[1][0] < 0.55 and "animals" in out[1][1]  # and then a real answer from the code
    assert not any("lost my train" in line for _, line in out)


def test_the_second_try_wins_when_the_first_hangs(monkeypatch, quick):
    tries = slow_model(monkeypatch, None, 0.02)
    out = [line for _, line in timed(Brain(APP), "Who decides?")]
    assert out == ["This is the second try."] and len(tries) == 2


def test_a_quick_model_is_asked_once(monkeypatch, quick):
    tries = slow_model(monkeypatch, 0.01)
    assert [line for _, line in timed(Brain(APP), "Who decides?")] == ["This is the first try."] and len(tries) == 1


def test_the_third_real_call_with_the_model_hanging_throughout(monkeypatch, quick):
    """26 Dec 2026: this caller waited seven seconds, twice, and never got her letter."""
    slow_model(monkeypatch, None)
    b = Brain(APP)
    b.heard("user", "So there's gonna be noise at night. What do I do about that?")
    first = " ".join(line for _, line in timed(b, "So there's gonna be noise at night. What do I do about that?"))
    assert "noted the noise" in first and "put that in a letter" in first
    said = "Yeah. I'd like that. And, also, my husband has a bad chest, and I'm afraid of the dust."
    b.heard("user", said)
    lines = [line for _, line in timed(b, said)]
    assert "form doesn't allow health details" in " ".join(lines)
    assert "night-time noise" in b.letter and "dust" in b.letter and "chest" not in b.letter


def test_a_letter_read_out_as_ordinary_talk_is_still_checked_and_kept(monkeypatch):
    """A test call on 30 Dec 2026: the model read the letter itself, so it skipped the checks and was lost."""
    talk = "Let me read that back to you. \"I am worried about noise at night, as my husband has a bad chest. Please put a strict limit on night noise.\"\n\nAre you happy with that?"
    b, lines = answers(monkeypatch, ("text", talk))
    assert b.letter == "Please put a strict limit on night noise."
    assert not any("chest" in line for line in lines) and lines[-1] == "Would you change anything?"


@pytest.mark.parametrize("offer, caller, forced", [
    ("Would you like me to put that in a letter for you?", "Yes, please.", True),
    ("Would you like me to put that in a letter to the council, asking for a traffic plan?", "Yeah, I'd like that. And I'm afraid of the dust.", True),
    ("Would you like me to put that in a letter for you?", "No, not yet.", False),
    ("Is there anything else you'd like to know?", "Yes, who decides?", False),
])
def test_a_yes_to_a_letter_has_to_make_a_letter(offer, caller, forced):
    b = Brain(APP)
    b.heard("model", offer)
    b.heard("user", caller)
    assert b.must_write() is forced


def test_a_change_to_the_letter_has_to_change_the_letter():
    b = Brain(APP)
    b.letter = "I am worried about the lorries."
    b.heard("user", "Put in that there's no footpath. People walk along it.")
    assert b.must_write()
