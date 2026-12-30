import asyncio
import dataclasses
import json
import pathlib
import time

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect
from twilio.request_validator import RequestValidator

import app as server
import register
from conversation import Call, news
from register import parse, unsupported_numbers

RECORD = json.loads((pathlib.Path(__file__).parent / "roscommon_2660613.json").read_text())["features"][0]["attributes"]
APP = parse(RECORD)
TOKEN, URL = "test-token", "https://calls.test"


def test_facts_come_from_the_record():
    assert (APP.tip_height_m, APP.cable_m, APP.cable_road, APP.entrance_road) == (168.9, 985, "L7135", "L7086")
    assert APP.is_turbine


def test_every_line_passes_the_number_check():
    for line in news(APP):
        assert unsupported_numbers(line, APP) == []


@pytest.mark.parametrize("line", ["It would be 196 metres tall.", "Cable under the L 7 1 5 3.", "It closes in 12 days.", "It would run for 40 years.", "It is 5 kilometres away.", "It would cost you 35 euro."])
def test_wrong_numbers_are_caught(line):
    assert unsupported_numbers(line, APP)
    with pytest.raises(ValueError):
        Call(APP).say([line])


@pytest.mark.parametrize("line", ["It would run for 35 years.", "The site is 12 hectares.", "Reference 2 6 6 0 6 1 3.", "A 4.5 megawatts turbine."])
def test_true_numbers_are_allowed(line):
    assert unsupported_numbers(line, APP) == []


def test_what_was_cut_off_is_remembered_and_told_later():
    call = Call(APP)
    call.reply("yes go on")
    call.interrupted("There's a wind turbine planned near you. It would be 169 metres to the tip of the")
    assert len(call.unheard) == 3
    lines = " ".join(call.reply("sorry, what does it cost?"))
    assert "twenty euro" in lines and lines.endswith("Will I go on?")  # one thing at a time
    rest = " ".join(call.reply("Do, yeah."))
    assert "169 metres" in rest and "entrance" in rest
    assert call.unheard == []


def test_a_question_about_the_road_is_not_answered_twice():
    call = Call(APP)
    call.reply("work away")
    call.interrupted("There's a wind turbine planned near you. It would be 169 metres to the tip of the blade. They'd also")
    lines = call.reply("hold on, is that our road they're digging up?")
    assert sum("cable" in s for s in lines) == 1 and sum("entrance" in s for s in lines) == 1


def test_no_date_is_ever_guessed():
    call = Call(APP, told=True)
    assert "won't guess" in " ".join(call.reply("when does it close?"))


def test_a_card_is_turned_down_kindly():
    assert "Keep your card safe" in Call(APP, told=True).reply("my card number is 4242 4242 4242 4242")[0]


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setenv("TWILIO_AUTH_TOKEN", TOKEN)
    monkeypatch.setenv("PUBLIC_URL", URL)
    monkeypatch.setenv("AI_PROJECT", "")
    monkeypatch.setenv("SECRETS_PROJECT", "")
    monkeypatch.setattr(server, "LOGS", tmp_path)
    monkeypatch.setattr(register, "fetch", lambda council, number, home=None: APP)
    return TestClient(server.app)


def sign(url, params):
    return {"X-Twilio-Signature": RequestValidator(TOKEN).compute_signature(url, params)}


def test_only_twilio_can_start_a_call(client):
    assert client.post("/voice", data={"CallSid": "CA1"}).status_code == 403
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/relay"):
            pass


def test_the_call_waits_for_pauses(client):
    reply = client.post("/voice", data={"CallSid": "CA1"}, headers=sign(f"{URL}/voice", {"CallSid": "CA1"}))
    assert reply.status_code == 200
    assert 'turnDetection="true"' in reply.text and 'url="wss://calls.test/relay"' in reply.text and "heather" in reply.text


def test_noise_and_echo_do_not_cut_it_off(client):
    reply = client.post("/voice", data={"CallSid": "CA1"}, headers=sign(f"{URL}/voice", {"CallSid": "CA1"}))
    assert 'echoPromptFiltering="true"' in reply.text and 'interruptSensitivity="medium"' in reply.text


def test_a_whole_call(client, tmp_path):
    def answer(ws):
        said = []
        while True:
            m = json.loads(ws.receive_text())
            said.append(m["token"])
            if m["last"]:
                return " ".join(said)

    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        ws.send_text(json.dumps({"type": "setup", "callSid": "CA1", "from": "+15550001111", "to": "+15550002222"}))
        ws.send_text(json.dumps({"type": "prompt", "voicePrompt": "Oh, heather. Work away.", "last": True}))
        assert "169 metres" in answer(ws)
        ws.send_text(json.dumps({"type": "interrupt", "utteranceUntilInterrupt": "There's a wind turbine planned near you.", "durationUntilInterruptMs": 900}))
        ws.send_text(json.dumps({"type": "prompt", "voicePrompt": "Is that our road they're digging up?", "last": True}))
        reply = answer(ws)
        assert "L 7 1 3 5" in reply and "Will I go on?" in reply
        ws.send_text(json.dumps({"type": "prompt", "voicePrompt": "Go on so.", "last": True}))
        assert "169 metres" in answer(ws)
        ws.send_text(json.dumps({"type": "prompt", "voicePrompt": "That's all, goodbye.", "last": True}))
        assert "Goodbye" in answer(ws)
        assert json.loads(ws.receive_text())["type"] == "end"
    log = next(tmp_path.glob("call-*.jsonl")).read_text()
    assert "interrupt" in log and "+1555" not in log


def test_an_expensive_call_is_over_the_limit():
    import ring

    assert ring.worst_cost(0.0945) < ring.MAX_COST < ring.worst_cost(0.50)


def test_it_waits_while_the_server_is_still_starting(monkeypatch):
    import ring

    monkeypatch.setattr(ring.time, "sleep", lambda _: None)
    replies = iter(["<html>502</html>", '{"ok": true}'])
    assert ring.wait_for(lambda: json.loads(next(replies)).get("ok"), 5, "never started") is True


def test_its_own_echo_does_not_count_as_the_caller():
    """What happened on the first real call: it heard itself through the speaker and stopped."""
    call = Call(APP)
    lines = call.reply("Yeah. I have the time. What's up?")
    call.interrupted("There's a wind turbine ")
    assert call.reply("There's a wind turn.") == lines
    assert call.unheard == []


@pytest.mark.parametrize("caller", ["A wind turbine planned near me?", "Hold on, is that our road?", "There's a wind in the trees outside"])
def test_a_real_interruption_is_not_mistaken_for_echo(caller):
    call = Call(APP)
    call.reply("go on")
    call.interrupted("There's a wind turbine planned near")
    assert not call.is_echo(caller)


def test_yep_then_work_away_still_gets_the_whole_news():
    call = Call(APP)
    call.reply("Yep.")
    call.interrupted("")  # the caller carried on before a word was spoken
    assert call.reply("Work away.") == news(APP)


def test_go_away_is_checked_once_because_work_away_sounds_like_it():
    """Second real call, 26 Dec 2026: 'Go away' was heard, it said goodbye, and then it kept talking."""
    call = Call(APP)
    call.reply("Yep.")
    call.interrupted("")
    assert "will I go on" in call.reply("Go away.")[0] and not call.finished
    assert call.reply("No, no, go on.") == news(APP) and not call.finished


@pytest.mark.parametrize("caller, leaves", [("Leave me be, please.", True), ("No.", True), ("Go on so.", False), ("Yes, tell me.", False), ("Go away.", True)])
def test_the_second_answer_is_final(caller, leaves):
    call = Call(APP)
    call.reply("Go away.")
    call.reply(caller)
    assert call.finished is leaves


@pytest.mark.parametrize("caller", ["Go away.", "I'm not interested.", "Leave me alone.", "Don't ring me again.", "Stop calling me."])
def test_it_leaves_when_told_to(caller):
    call = Call(APP, told=True)
    assert call.reply(caller) == ["No bother at all, I'll leave you be. Goodbye."] and call.finished


def test_two_halves_of_a_sentence_are_one_turn(client, monkeypatch):
    """'The noise So' and then 'there's gonna be noise at night' were answered as two questions."""
    heard = []
    original = Call.reply

    def reply(self, caller):
        heard.append(caller)
        return original(self, caller)

    monkeypatch.setattr(Call, "reply", reply)
    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        ws.send_text(json.dumps({"type": "prompt", "voicePrompt": "Yep.", "last": True}))
        while not json.loads(ws.receive_text())["last"]:
            pass
        ws.send_text(json.dumps({"type": "interrupt", "utteranceUntilInterrupt": "", "durationUntilInterruptMs": 0}))
        ws.send_text(json.dumps({"type": "prompt", "voicePrompt": "Work away.", "last": True}))
        assert "wind turbine" in json.loads(ws.receive_text())["token"]
    assert heard == ["Yep.", "Yep. Work away."]


def test_it_waits_longer_before_deciding_the_caller_is_done(client):
    reply = client.post("/voice", data={"CallSid": "CA1"}, headers=sign(f"{URL}/voice", {"CallSid": "CA1"}))
    assert 'turnMinSilence="600"' in reply.text and 'speechTimeout="1200"' in reply.text and "work away" in reply.text


def test_go_on_after_cutting_in_gets_the_rest_of_the_news():
    """The slow speaker of 30 Dec 2026: 'Go on', with the line's own words mixed in, never heard the height."""
    call = Call(APP)
    call.reply("Yes.")
    call.interrupted("There's a wind turbine planned near you")
    rest = " ".join(call.reply("Go on. Wind turbine plans near you."))
    assert "169 metres" in rest and "entrance" in rest


@pytest.fixture
def thinking(monkeypatch):
    """A model that takes 0.3 s and says back the last thing it was told."""
    asked = []

    async def stream(self, which=0):
        asked.append(self.history[-1]["parts"][0]["text"])
        await asyncio.sleep(0.3)
        yield "text", f"You said: {asked[-1]} "

    async def warm_up(self):
        pass

    monkeypatch.setattr(server.Brain, "stream", stream)
    monkeypatch.setattr(server.Brain, "warm_up", warm_up)
    monkeypatch.setattr(server.Brain, "ready", property(lambda self: True))
    return asked


def says(ws, words, last=True):
    ws.send_text(json.dumps({"type": "prompt", "voicePrompt": words, "last": last}))


def hears(ws) -> tuple[float, str]:
    """The next whole reply, and how long its first words took."""
    start, first, text = time.monotonic(), None, ""
    while True:
        message = json.loads(ws.receive_text())
        if message["type"] == "text":
            first = first or time.monotonic() - start
            text += message["token"]
            if message["last"]:
                return first, text.strip()


def told_the_news(ws):
    says(ws, "Yep.")
    hears(ws)
    ws.send_text(json.dumps({"type": "info", "name": "agentSpeaking", "value": "on"}))


def test_the_answer_is_begun_while_the_caller_finishes(client, thinking):
    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        told_the_news(ws)
        says(ws, "when would they finish", last=False)
        time.sleep(0.8)
        says(ws, "When would they finish?")
        first, text = hears(ws)
    assert first < 0.1 and text == "You said: when would they finish" and len(thinking) == 1


@pytest.mark.parametrize("so_far, final", [("when would they", "When would they finish?"), ("I would", "I would not."), ("tell them yes", "Tell them yes, but leave my name out.")])
def test_one_more_word_and_the_early_answer_is_never_heard(client, thinking, so_far, final):
    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        told_the_news(ws)
        says(ws, so_far, last=False)
        time.sleep(0.6)
        says(ws, final)
        assert hears(ws)[1].endswith(f"You said: {final}")


def test_what_the_code_answers_costs_no_thinking(client, thinking):
    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        told_the_news(ws)
        says(ws, "how much does it cost", last=False)
        time.sleep(0.3)
        says(ws, "How much does it cost?")
        assert "twenty euro" in hears(ws)[1]
    assert thinking == []


def test_a_caller_who_keeps_pausing_does_not_run_up_a_bill(client, thinking):
    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        told_the_news(ws)
        words = "well I was wondering about the way they"
        for n in range(2, 8):
            says(ws, " ".join(words.split()[:n]), last=False)
            time.sleep(0.25)
        says(ws, words)
        hears(ws)
    assert len(thinking) <= server.DRAFTS_PER_TURN + 1


def test_two_halves_are_one_turn_even_when_begun_early(client, thinking):
    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        told_the_news(ws)
        says(ws, "When would they")
        time.sleep(0.05)
        says(ws, "finish", last=False)
        time.sleep(0.6)
        says(ws, "finish?")
        text = hears(ws)[1]
        while not text.endswith("finish"):  # the reply to the first half, stopped by the second
            text = hears(ws)[1]
    assert text.endswith("You said: When would they finish")


def test_the_longest_question_of_the_pilot_still_gets_a_head_start(client, thinking):
    """30 Dec 2026: every new word began an answer, so none was left for the finished question."""
    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        told_the_news(ws)
        words = "people going up there at night. Would they have lights?".split()
        for n in range(2, len(words) + 1):
            says(ws, " ".join(words[:n]), last=False)
            time.sleep(0.05)
        time.sleep(0.7)
        says(ws, " ".join(words))
        first, _ = hears(ws)
    assert first < 0.1 and len(thinking) == 1


@pytest.mark.parametrize("heard", ["", "You said", "Let me see now."])
def test_talked_over_in_its_first_words_means_they_had_not_finished(client, thinking, heard):
    """'I'm afraid of the' ... 'dust.': the line had said two words by then (30 Dec 2026)."""
    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        told_the_news(ws)
        says(ws, "When would they")
        hears(ws)
        ws.send_text(json.dumps({"type": "info", "name": "agentSpeaking", "value": "on"}))
        ws.send_text(json.dumps({"type": "interrupt", "utteranceUntilInterrupt": heard, "durationUntilInterruptMs": 300}))
        says(ws, "finish it?")
        assert hears(ws)[1].endswith("You said: When would they finish it?")


@pytest.mark.parametrize("said, answer", [("That's lovely, thanks.", "You're welcome."), ("Thanks a million.", "You're welcome."), ("Who decides it in the end?", "Roscommon County Council decides it, and it has to consider the letters people send in.")])
def test_small_things_are_answered_at_once(said, answer):
    call = Call(APP)
    call.reply("work away")
    assert call.reply(said)[0] == answer


@pytest.mark.parametrize("said", ["Lovely, but take out the bit about the road.", "Grand, and put in the dust as well.", "Great, is it far?"])
def test_thanks_with_something_after_it_is_not_small(said):
    call = Call(APP)
    call.reply("work away")
    assert "welcome" not in " ".join(call.reply(said) or [])


def test_a_worry_in_two_halves_is_one_worry(client, thinking):
    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        told_the_news(ws)
        says(ws, "I'd be worried about the noise and the")
        assert "the noise." in hears(ws)[1]
        ws.send_text(json.dumps({"type": "info", "name": "agentSpeaking", "value": "on"}))
        ws.send_text(json.dumps({"type": "interrupt", "utteranceUntilInterrupt": "I hear", "durationUntilInterruptMs": 300}))
        says(ws, "lorries.")
        assert "the noise and the lorries." in hears(ws)[1]
    assert thinking == []


def test_go_on_with_an_echo_heard_as_a_question():
    call = Call(APP)
    call.reply("Yes.")
    call.interrupted("There's a wind turbine planned near you")
    assert "169 metres" in " ".join(call.reply("Go on. The wind turbine plans near you?"))


def test_a_caller_who_repeats_it_as_a_question_is_still_heard():
    call = Call(APP)
    call.reply("Yes.")
    call.interrupted("There's a wind turbine planned near you")
    assert call.without_echo("A wind turbine planned near you?") == "A wind turbine planned near you?"


def test_it_hears_out_a_sentence_that_stops_on_the(client, thinking):
    """The word 'dust' came 0.7 s after 'I'm afraid of the', just as the line began to speak (30 Dec 2026)."""
    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        told_the_news(ws)
        says(ws, "I'm afraid of the")
        time.sleep(0.5)
        says(ws, "dust", last=False)
        time.sleep(1.2)  # still talking when the wait would have run out
        says(ws, "dust.")
        assert hears(ws)[1].startswith("I hear you about the dust.")


def test_it_does_not_wait_for_ever(client, thinking, monkeypatch):
    monkeypatch.setattr(server, "HEAR_OUT", 0.2)
    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        told_the_news(ws)
        says(ws, "I'd be worried about the noise and the")
        first, text = hears(ws)
    assert 0.15 < first < 0.4 and "the noise" in text


@pytest.fixture
def a_kilometre_away(monkeypatch):
    monkeypatch.setattr(server, "record", lambda: dataclasses.replace(APP, distance_km=1.07))


def cuts_in(ws, heard="You said: Is there a second one"):
    ws.send_text(json.dumps({"type": "info", "name": "agentSpeaking", "value": "on"}))
    ws.send_text(json.dumps({"type": "info", "name": "agentSpeaking", "value": "off"}))
    ws.send_text(json.dumps({"type": "interrupt", "utteranceUntilInterrupt": heard, "durationUntilInterruptMs": 900}))


def test_faiths_cut_in_word_by_word(client, thinking, a_kilometre_away):
    """30 Dec 2026: 'Wish.' 'So is that...' 'is that right behind my house?' It talked over her three times."""
    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        told_the_news(ws)
        says(ws, "Is there a second one?")
        hears(ws)
        cuts_in(ws)
        says(ws, "Wish.")
        time.sleep(0.5)
        says(ws, "So is", last=False)
        time.sleep(0.4)
        says(ws, "So is that...")
        time.sleep(0.6)
        says(ws, "is that right", last=False)
        time.sleep(0.5)
        says(ws, "is that right behind my house?")
        first, text = hears(ws)  # the first thing it says after she cut in is the answer
    assert text.startswith("It's about 1.1 kilometres from your home") and first < 0.3


def test_one_stray_word_gets_a_go_on(client, thinking, monkeypatch):
    monkeypatch.setattr(server, "HEAR_OUT", 0.2)
    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        told_the_news(ws)
        says(ws, "Is there a second one?")
        hears(ws)
        cuts_in(ws)
        says(ws, "Wish.")
        assert hears(ws)[1] == server.LISTENING


def test_a_short_answer_that_is_not_after_a_cut_in_is_not_made_to_wait(client, thinking):
    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        told_the_news(ws)
        says(ws, "The lorries.")
        first, text = hears(ws)
    assert first < 0.3 and "the lorries" in text


def test_it_says_nothing_while_the_caller_is_talking(client, thinking):
    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        told_the_news(ws)
        says(ws, "Is there a second one?")
        time.sleep(0.1)  # the model is still thinking
        says(ws, "or a third", last=False)
        time.sleep(0.6)
        says(ws, "Or a third?")
        assert hears(ws)[1].lower().rstrip("?") == "you said: is there a second one? or a third"


def test_cutting_in_on_the_letter_is_answered_and_then_the_letter_is_offered_again(client, thinking, a_kilometre_away, monkeypatch):
    async def stream(self, which=0):
        yield "letter", "I am worried about the noise at night. I ask the council to put a limit on it."

    monkeypatch.setattr(server.Brain, "stream", stream)
    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        told_the_news(ws)
        for said in ("I'm worried about the noise.", "Yes, please do."):
            says(ws, said)
            reply = hears(ws)[1]
            ws.send_text(json.dumps({"type": "info", "name": "agentSpeaking", "value": "on"}))
        assert "Here it is" in reply
        cuts_in(ws, "I'll write that down for you now. Here it is, nice")
        says(ws, "Is that right behind my house?")
        answer = hears(ws)[1]
        assert answer.startswith("It's about 1.1 kilometres") and answer.endswith(server.BACK_TO_LETTER)
        ws.send_text(json.dumps({"type": "info", "name": "agentSpeaking", "value": "on"}))
        says(ws, "Yeah.")
        assert "I am worried about the noise at night." in hears(ws)[1]


@pytest.mark.parametrize("said", ["I think that's fine.", "That's good.", "No, that's fine, thanks."])
def test_thats_fine_needs_no_thinking(said):
    call = Call(APP, told=True)
    call.has_letter = True
    assert call.reply(said)[0] == "That's your letter done, so."


def test_the_offer_to_go_back_survives_being_talked_over(client, thinking, a_kilometre_away, monkeypatch):
    async def stream(self, which=0):
        yield "letter", "I am worried about the noise at night."

    monkeypatch.setattr(server.Brain, "stream", stream)
    with client.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        told_the_news(ws)
        for said in ("I'm worried about the noise.", "Yes, please do."):
            says(ws, said)
            hears(ws)
            ws.send_text(json.dumps({"type": "info", "name": "agentSpeaking", "value": "on"}))
        cuts_in(ws, "I'll write that down for you now. Here it is, nice")
        for piece, pause in (("Wish.", 0.9), ("So is that?", 0.9)):
            says(ws, piece)
            time.sleep(pause)
        says(ws, "Is that right behind my house?")
        answer = hears(ws)[1]
    assert answer.startswith("It's about 1.1 kilometres") and answer.endswith(server.BACK_TO_LETTER)
