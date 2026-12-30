import json
import pathlib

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
