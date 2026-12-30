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
    async def stream(self, which=0):
        for piece in pieces:
            yield piece

    monkeypatch.setattr(Brain, "stream", stream)
    b = Brain(APP)
    b.heard("user", "I'm worried about the noise at night, and the lorries.")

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


@pytest.mark.parametrize("caller", ["How long will it be there?", "Will it make a shadow on the house?", "How loud is the noise at night?", "I like the look of it, to be honest.", "I'm not worried about the noise at all.", "Will the council listen to me?"])
def test_open_questions_go_to_the_model(caller):
    assert Call(APP, told=True).reply(caller) is None


@pytest.mark.parametrize("caller, answer", [("Does it cost anything?", "twenty euro"), ("When does it close?", "won't guess"), ("Hold on, is that our road they're digging up?", "L 7 1 3 5"), ("Are you a real person?", "automated line"), ("When would they start building?", "won't guess"), ("What's a Natura Impact Statement?", "nature sites"), ("Can they build it if I say no?", "has to consider"), ("Who would I complain to?", "Roscommon County Council"), ("Is that right by my house?", "1.1 kilometres"), ("Okay. Well, it's, like, right by my house.", "1.1 kilometres")])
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
        b.backup.listen(caller)
        lines = [line async for line in b.answer(caller)]
        return lines, b.meter.calls, b.meter.spent  # read straight after the answer, not later

    lines, *counted = asyncio.run(go())
    return counted, lines


def test_a_letter_is_counted_before_the_call_goes_on(monkeypatch):
    letter = part(functionCall={"name": "write_letter", "args": {"letter": "I ask for a limit on night noise."}})
    end = {"usageMetadata": {"promptTokenCount": 2000, "candidatesTokenCount": 40}}
    (calls, spent), lines = ask(monkeypatch, lambda r: httpx.Response(200, text=sse(letter, end)))
    assert calls == 1 and spent == pytest.approx(2000 * 1.502e-6 + 40 * 7.508e-6)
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
    async def stream(self, which=0):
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
    monkeypatch.setattr(brain_module, "LETTER_GIVE_UP_AFTER", 0.5)


def slow_model(monkeypatch, *delays):
    """Each try starts to answer after its own delay; None never answers."""
    tries = []

    async def stream(self, which=0):
        delay, name = delays[min(len(tries), len(delays) - 1)], ["first", "second"][min(len(tries), 1)]
        tries.append(delay)
        await asyncio.sleep(3600 if delay is None else delay)
        yield "text", f"This is the {name} try. "

    monkeypatch.setattr(Brain, "stream", stream)
    return tries


def timed(b, caller):
    b.backup.listen(caller)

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
    assert out[1][0] < 0.55 and "can't answer" in out[1][1] and "animals" in out[2][1]  # and then a real answer from the code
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
    ("Would you like to know anything else, or would you like to write to the council?", "There's going to be noise at night. What do I do about that?", False),
    ("Would you like me to put that in a letter for you?", "Do you think they'd listen?", False),
    ("Would you like me to put that in a letter for you?", "I would, please.", True),
    ("Would you like me to put that in a letter for you?", "Ah sure go on so.", True),
    ("Would you like me to put that in a letter for you?", "Don't.", False),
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


def test_a_draft_that_is_thrown_away_leaves_no_letter(monkeypatch):
    async def stream(self, which=0):
        yield "letter", "I am worried about the lorries."

    monkeypatch.setattr(Brain, "stream", stream)

    async def go():
        b = Brain(APP)
        b.heard("user", "The lorries. Yes")
        draft = brain_module.Draft(b.twin())
        await draft.task
        draft.stop()
        return b, draft

    b, draft = asyncio.run(go())
    assert draft.brain.letter and b.letter == "" and len(b.history) == 1


def test_a_yes_to_a_letter_is_answered_at_once(monkeypatch, quick):
    """The letter comes whole, so it is the slowest answer. The caller hears what is happening meanwhile."""
    async def stream(self, which=0):
        await asyncio.sleep(0.3)
        yield "letter", "I am worried about the lorries."

    monkeypatch.setattr(Brain, "stream", stream)
    b = Brain(APP)
    b.heard("user", "I'm worried about the lorries.")
    b.heard("model", "Would you like me to put that in a letter for you?")
    b.heard("user", "Yes please.")
    out = timed(b, "Yes please.")
    assert out[0][1] == brain_module.WRITING and out[0][0] < 0.05
    assert b.letter == "I am worried about the lorries." and not any(line in brain_module.HOLDING for _, line in out)


def test_the_second_try_goes_to_a_different_model(monkeypatch, quick):
    asked = []

    async def stream(self, which=0):
        asked.append(brain_module.MODELS[which][0])
        await asyncio.sleep(3600 if which == 0 else 0.01)
        yield "text", "The council reads every letter. "

    monkeypatch.setattr(Brain, "stream", stream)
    assert [line for _, line in timed(Brain(APP), "Do they read them?")] == ["The council reads every letter."]
    assert len(set(asked)) == 2


def test_an_unexpected_fault_is_a_failure_and_not_a_wait(monkeypatch, quick):
    async def stream(self, which=0):
        raise ValueError("not what Google usually sends")
        yield

    monkeypatch.setattr(Brain, "stream", stream)
    out = timed(Brain(APP), "I'm worried about the lorries.")
    assert out[0][0] < 0.2 and "lorries" in out[0][1]


@pytest.mark.parametrize("said, tool", [("I'd be worried about the lorries.", False), ("Would you put that in a letter for me?", True), ("Tell them I'm worried about the lorries.", True)])
def test_no_letter_is_written_before_one_is_wanted(said, tool):
    b = Brain(APP)
    b.heard("user", said)
    assert b.may_write() is tool


def test_a_letter_nobody_heard_was_never_written():
    b = Brain(APP)
    b.heard("user", "Yes, and I'm afraid of the")
    b.letter = "I am worried about the noise."
    b.heard("model", "Here it is.")
    b.unsaid()
    b.heard("user", "dust.")
    assert b.letter == "" and b.history[-1]["parts"][0]["text"] == "Yes, and I'm afraid of the dust."


@pytest.mark.parametrize("caller, first", [
    ("And lorries coming down that narrow road.", "I hear you about the lorries."),
    ("It'll take the value off the house.", "I hear you about the value of your home."),
    ("There's going to be noise at night. What do I do about that?", "You can write to the council about the noise."),
    ("My husband has a bad chest and I'm afraid of the dust from the digging.", "I hear you about the dust."),
])
def test_a_worry_never_waits_for_the_model(caller, first):
    call, b = Call(APP, told=True), Brain(APP)
    b.heard("user", caller)
    lines = brain_module.by_code(call, b, caller)
    assert lines[0] == first and "letter" in lines[1] and b.backup.worries


def test_a_yes_goes_to_the_letter_even_with_another_worry_in_it():
    call, b = Call(APP, told=True), Brain(APP)
    b.heard("model", "I hear you about the noise. Will I put that in a letter to the council for you?")
    said = "Yeah, I'd like that. And my husband has a bad chest, and I'm afraid of the dust."
    b.heard("user", said)
    assert b.must_write() and brain_module.by_code(call, b, said) is None


def test_lovely_after_an_offer_is_a_yes_and_not_a_thank_you():
    call, b = Call(APP, told=True), Brain(APP)
    b.heard("model", "Will I put that in a letter to the council for you?")
    b.heard("user", "Lovely, thanks.")
    assert brain_module.by_code(call, b, "Lovely, thanks.") is None


def offered(caller, worry="I'm worried about the noise."):
    call, b = Call(APP, told=True), Brain(APP)
    for said in (worry, caller):
        b.heard("user", said)
        if lines := brain_module.by_code(call, b, said):
            b.heard("model", " ".join(lines))
    return call, b


def test_a_yes_to_the_codes_own_offer_ends_in_a_letter_with_the_model_hanging(monkeypatch, quick):
    slow_model(monkeypatch, None)
    _, b = offered("Yes please.")
    said = " ".join(line for _, line in timed(b, "Yes please."))
    assert said.startswith(brain_module.WRITING) and "limit on night-time noise" in said and "get that" not in said


def test_a_yes_with_nothing_to_write_asks_what_to_say(monkeypatch, quick):
    slow_model(monkeypatch, None)
    b = Brain(APP)
    b.heard("model", "Would you like me to put that in a letter to the council for you?")
    b.heard("user", "Yes.")
    assert "in your own words" in timed(b, "Yes.")[-1][1]


@pytest.mark.parametrize("caller", ["Read it to me again.", "Say that again?", "Would you read it back?"])
def test_a_letter_is_read_again_word_for_word(caller):
    call, b = Call(APP, told=True), Brain(APP)
    b.letter = "I am worried about the noise. I ask for a limit on it."
    b.heard("user", caller)
    assert brain_module.by_code(call, b, caller)[1:3] == ["I am worried about the noise.", "I ask for a limit on it."]


def test_a_change_that_did_not_happen_is_owned_up_to(monkeypatch, quick):
    slow_model(monkeypatch, None)
    b = Brain(APP)
    b.letter = "I am worried about the noise. I ask for a limit on it."
    b.heard("user", "Take out the second sentence.")
    assert "as it was" in " ".join(line for _, line in timed(b, "Take out the second sentence."))


def test_yes_do_that_is_a_yes_to_the_letter_even_with_news_left_over():
    call, b = Call(APP), Brain(APP)
    call.reply("Yes.")
    call.interrupted("There's a wind turbine planned near you")  # the slow speaker, 30 Dec 2026
    assert call.unheard
    b.heard("model", "I hear you about the lorries. Will I put that in a letter to the council for you?")
    b.heard("user", "Yes. Do that.")
    assert brain_module.by_code(call, b, "Yes. Do that.") is None


def test_the_letter_never_holds_a_worry_they_did_not_say(monkeypatch):
    b = Brain(APP)
    said = "There's going to be noise at night. My husband has a bad chest, and I'm afraid of the"
    b.heard("user", said)
    b.backup.listen(said)
    b.read_back("I am worried about noise at night. I am also worried about dust from the building works, and I ask the council to control it.")
    assert b.letter == "I am worried about noise at night."


def test_what_they_did_say_survives_beside_a_guess():
    b = Brain(APP)
    b.heard("user", "I'm worried about the noise.")
    b.backup.listen("I'm worried about the noise.")
    b.read_back("I am worried about the noise and the dust.")
    assert "noise" in b.letter and "dust" not in b.letter


def test_a_traffic_plan_is_a_fair_request_for_a_road_with_no_footpath():
    b = Brain(APP)
    b.heard("user", "There's no footpath, people walk along it.")
    b.read_back("There is no footpath and people walk along the road. I ask the council to require a traffic plan.")
    assert "traffic plan" in b.letter


def test_no_filler_is_said_to_someone_who_has_just_cut_in(monkeypatch, quick):
    slow_model(monkeypatch, None)
    b = Brain(APP)

    async def go():
        return [line async for line in b.answer("Who are they, though?", just_cut_in=True)]

    lines = asyncio.run(go())
    assert lines and not any(line in brain_module.HOLDING for line in lines)


@pytest.mark.parametrize("said, writes", [("Is that right behind my house?", False), ("Would you put in the lorries as well?", True), ("Take out the second sentence.", True)])
def test_a_question_is_not_answered_with_the_letter(said, writes):
    b = Brain(APP)
    b.letter = "I am worried about the noise."
    b.heard("user", said)
    assert b.may_write() is writes


def test_faiths_worry_was_only_half_heard():
    call, b = Call(APP, told=True), Brain(APP)
    said = "Wait. Like, right behind my house. I'm worried about the noise and it devaluing the house."
    b.heard("user", said)
    lines = brain_module.by_code(call, b, said)
    assert lines[0].startswith("It's about 1.1 kilometres") and lines[1] == "I hear you about the noise and the value of your home."


def test_the_first_letter_holds_every_worry_even_if_the_model_drops_one():
    b = Brain(APP)
    said = "I'm worried about the noise and it devaluing the house."
    b.heard("user", said)
    b.backup.listen(said)
    b.read_back("I am worried about the noise from the turbine.")
    assert "noise" in b.letter and "value of my home" in b.letter


def test_a_worry_taken_out_stays_out():
    b = Brain(APP)
    b.heard("user", "I'm worried about the noise and the lorries.")
    b.backup.listen("I'm worried about the noise and the lorries.")
    b.letter = "I am worried about the noise. I am worried about the lorries."
    b.heard("user", "Take out the lorries.")
    b.read_back("I am worried about the noise.")
    assert b.letter == "I am worried about the noise."


def test_yes_goes_back_to_the_letter_and_does_not_write_a_new_one():
    call, b = Call(APP, told=True), Brain(APP)
    b.letter, call.offered_letter = "I am worried about the noise.", True
    b.heard("model", "You can write to the council about it. Will I go back to your letter?")
    b.heard("user", "Yes please.")
    assert brain_module.by_code(call, b, "Yes please.")[1] == "I am worried about the noise."


@pytest.mark.parametrize("said, writes", [("Yes.", False), ("I think so.", False), ("Say it's the lorries at night.", True), ("Make it shorter.", True), ("And there's no footpath.", True), ("That's wrong, I never said that.", True)])
def test_the_letter_is_rewritten_only_when_something_changes(said, writes):
    b = Brain(APP)
    b.letter = "I am worried about the noise."
    b.heard("user", said)
    assert b.may_write() is writes


def test_reading_out_the_letter_is_not_an_answer_to_a_question(monkeypatch):
    async def stream(self, which=0):
        yield "text", "That's in. I am worried about the noise. I ask the council for a limit. "

    monkeypatch.setattr(Brain, "stream", stream)
    b = Brain(APP)
    b.letter = "I am worried about the noise."
    b.heard("user", "So is that near the school?")
    said = " ".join(line for _, line in timed(b, "So is that near the school?"))
    assert "I am worried" not in said
