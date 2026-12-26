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


@pytest.mark.parametrize("caller", ["And lorries coming down that narrow road.", "It'll take the value off the house.", "When would they start building?", "Is it right by my house?", "My husband has a bad chest and I'm afraid of the dust from the digging."])
def test_open_questions_and_worries_go_to_the_model(caller):
    assert Call(APP, told=True).reply(caller) is None


@pytest.mark.parametrize("caller, answer", [("Does it cost anything?", "twenty euro"), ("When does it close?", "won't guess"), ("Hold on, is that our road they're digging up?", "L 7 1 3 5"), ("Are you a real person?", "automated line")])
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


def ask(monkeypatch, handler) -> tuple[Brain, list[str]]:
    monkeypatch.setattr(brain_module.Token, "get", classmethod(lambda cls: "t"))
    b = Brain(APP)
    b.project = "p"
    b.heard("user", "I'm worried about the noise. Put it in a letter.")

    async def go():
        b.http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        lines = [line async for line in b.answer()]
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


def test_two_stalls_end_in_a_polite_line(monkeypatch):
    def handler(request):
        raise httpx.ReadTimeout("stalled")

    _, lines = ask(monkeypatch, handler)
    assert lines == ["Sorry, I lost my train of thought there. Would you say that again?"]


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
