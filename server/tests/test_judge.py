"""The judges' page, against a pretend Twilio: nothing here rings a phone or costs anything."""

import json
import time
from types import SimpleNamespace as Thing

import pytest
from fastapi.testclient import TestClient
from twilio.request_validator import RequestValidator

import app as server
import feed as feeds
import judge
import register
from test_call import APP, TOKEN, URL, sign

SITE = {"origin": "https://planningnotice.web.app"}
PHONE = "+442079460123"


class PretendTwilio:
    def __init__(self):
        self.listed, self.rung, self.money = [], [], "38.00"
        self.country, self.valid, self.price = "GB", True, "0.0158"
        self.calls = Thing(list=lambda **_: list(self.listed), create=lambda **k: self.rung.append(k))
        self.balance = Thing(fetch=lambda: Thing(balance=self.money))
        look = lambda number: Thing(fetch=lambda: Thing(valid=self.valid, country_code=self.country, phone_number=number))
        self.lookups = Thing(v2=Thing(phone_numbers=look))
        price = lambda number: Thing(fetch=lambda **_: Thing(outbound_call_prices=[{"current_price": self.price}]))
        self.pricing = Thing(v2=Thing(voice=Thing(numbers=price)))


def past(to=PHONE, seconds=60, status="completed", came_from="+16315550000"):
    return Thing(to=to, _from=came_from, duration=str(seconds), status=status)


@pytest.fixture
def twilio(monkeypatch):
    pretend = PretendTwilio()
    monkeypatch.setattr(judge, "client", lambda: pretend)
    monkeypatch.setattr(judge, "LIMITS", judge.Limits())
    return pretend


@pytest.fixture
def page(twilio, monkeypatch, tmp_path):
    for name, value in {"TWILIO_AUTH_TOKEN": TOKEN, "PUBLIC_URL": URL, "AI_PROJECT": "", "SECRETS_PROJECT": "", "TWILIO_NUMBER": "+16315550000", "TWILIO_ACCOUNT_SID": "AC" + "0" * 32, "TWILIO_API_KEY": "SK" + "0" * 32, "TWILIO_API_SECRET": "s" * 32, "TWIML_APP_SID": "AP" + "0" * 32, "TRIES_PER_HOUR": "50"}.items():
        monkeypatch.setenv(name, value)
    for name in ("JUDGE_OPEN", "JUDGE_USD_PER_DAY", "BALANCE_FLOOR", "DIAL_IN"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr(server, "LOGS", tmp_path)
    monkeypatch.setattr(server, "_record", {})
    monkeypatch.setattr(register, "fetch", lambda council, number, home=None: APP)
    return TestClient(server.app)


def ring(page, phone=PHONE, mine=True, headers=SITE):
    return page.post("/api/judge/ring", json={"phone": phone, "mine": mine}, headers=headers)


def test_it_rings_the_number_that_was_typed(page, twilio):
    reply = ring(page, "+44 (20) 7946-0123")
    assert reply.status_code == 200 and reply.json()["code_word"] in feeds.CODE_WORDS
    call = twilio.rung[0]
    assert call["to"] == PHONE and call["time_limit"] <= 260 and call["url"].endswith(reply.json()["watch"])


def test_the_same_phone_is_not_rung_twice_at_once(page, twilio):
    assert ring(page).status_code == 200
    assert ring(page).status_code == 409 and len(twilio.rung) == 1


def test_a_phone_gets_three_calls_a_day_even_after_a_restart(page, twilio):
    twilio.listed = [past(), past(), past()]  # Twilio remembers them; this server has only just started
    reply = ring(page)
    assert reply.status_code == 429 and "browser" in reply.json()["detail"] and not twilio.rung


def test_the_day_has_a_money_limit(page, twilio):
    twilio.listed = [past(to=f"+4479460000{n:02d}", seconds=200) for n in range(5)]  # 5 calls, 4 minutes each at the dearest price
    assert ring(page).status_code == 503 and not twilio.rung
    assert page.get("/api/judge/status").json()["open"] is False


def test_it_stops_while_there_is_still_credit_left(page, twilio):
    twilio.money = "4.99"
    assert ring(page).status_code == 503 and page.post("/api/judge/browser", headers=SITE).status_code == 503


def test_it_can_be_closed(page, twilio, monkeypatch):
    monkeypatch.setenv("JUDGE_OPEN", "0")
    assert ring(page).status_code == 503 and not twilio.rung


@pytest.mark.parametrize("country, price, valid", [("GB", "0.90", True), ("GB", "0.0158", False), ("CU", "0.10", True)])
def test_dear_wrong_or_far_numbers_are_refused(page, twilio, country, price, valid):
    twilio.country, twilio.price, twilio.valid = country, price, valid
    assert ring(page).status_code == 422 and not twilio.rung


@pytest.mark.parametrize("phone", ["2079460123", "", "+4", "+16315550000", "+4420794601234567890"])
def test_numbers_it_never_rings(page, twilio, phone):
    assert ring(page, phone).status_code == 422 and not twilio.rung


def test_only_from_our_page_and_only_your_own_phone(page, twilio):
    assert ring(page, headers={"origin": "https://elsewhere.example"}).status_code == 403
    assert ring(page, headers={}).status_code == 403
    assert ring(page, mine=False).status_code == 422 and not twilio.rung


def test_one_place_cannot_keep_trying(page, twilio, monkeypatch):
    monkeypatch.setenv("TRIES_PER_HOUR", "2")
    twilio.valid = False
    assert [ring(page).status_code for _ in range(3)] == [422, 422, 429]


def test_a_browser_call_gets_a_token_that_can_only_reach_this_line(page, twilio):
    import jwt

    got = page.post("/api/judge/browser", headers=SITE).json()
    grant = jwt.decode(got["token"], options={"verify_signature": False})["grants"]["voice"]
    assert grant["outgoing"]["application_sid"] == "AP" + "0" * 32 and "incoming" not in grant


def voice(page, form, query=""):
    return page.post(f"/voice{query}", data=form, headers=sign(f"{URL}/voice{query}", form))


def test_the_call_opens_with_the_code_word_on_the_page(page, twilio):
    got = ring(page).json()
    reply = voice(page, {"CallSid": "CA1", "Direction": "outbound-api"}, f"?watch={got['watch']}")
    assert f"your code word is {got['code_word']}" in reply.text and "You asked for this call on our website" in reply.text


def test_someone_who_rings_the_line_is_told_what_it_is(page, twilio):
    form = {"CallSid": "CA1", "Direction": "inbound", "From": PHONE}
    assert "as if you lived near Knockcroghery" in voice(page, form).text
    twilio.money = "1.00"
    judge.LIMITS.read_at = 0
    closed = voice(page, form).text
    assert "<Hangup/>" in closed and "ConversationRelay" not in closed


def watched(page, got, after=0):
    return page.get(f"/api/judge/watch/{got['watch']}?after={after}").json()


def test_the_page_shows_each_sentence_as_it_is_spoken_and_then_the_letter(page, twilio):
    got = page.post("/api/judge/browser", headers=SITE).json()
    word = got["code_word"]
    with page.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        tell = lambda **m: ws.send_text(json.dumps(m))

        def reply():
            out = []
            while True:
                m = json.loads(ws.receive_text())
                if m.get("token", "").strip():
                    out.append(m["token"])
                if m.get("last"):
                    return out

        def play(lines):
            tell(type="info", name="agentSpeaking", value="on")
            for line in lines:
                tell(type="info", name="tokensPlayed", value=line)
            tell(type="info", name="agentSpeaking", value="off")

        hello = f"Hello, it's Planning Notice, an automated planning line. You asked for this call on our website, and your code word is {word}. Have you a minute?"
        tell(type="setup", callSid="CA1", customParameters={"watch": got["watch"], "hello": hello})
        time.sleep(0.2)
        first = [e for e in watched(page, got)["events"] if e["kind"] == "say"]
        assert len(first) == 1  # only the sentence being spoken, not the whole greeting
        play(["Hello, it's Planning Notice, an automated planning line.", f"You asked for this call on our website, and your code word is {word}.", "Have you a minute?"])
        for said in ("Go on.", "I'm worried about the noise."):
            tell(type="prompt", voicePrompt=said, last=True)
            play(reply())
        tell(type="prompt", voicePrompt="Yes please.", last=True)
        reply()
        time.sleep(0.2)
    seen = watched(page, got)
    kinds = [e["kind"] for e in seen["events"]]
    said = [e["text"] for e in seen["events"] if e["kind"] == "say"]
    assert kinds[0] == "status" and kinds[-1] == "status" and seen["over"]
    assert "I'm worried about the noise." in said and any("169 metres" in s for s in said)
    assert any(e["kind"] == "fact" and e["label"] == "Tip height" for e in seen["events"])
    assert not any(PHONE in json.dumps(e) for e in seen["events"])


def test_no_answer_is_shown_on_the_page(page, twilio):
    got = ring(page).json()
    form = {"CallSid": "CA1", "CallStatus": "no-answer", "To": PHONE}
    query = f"/status?watch={got['watch']}"
    assert page.post(query, data=form).status_code == 403  # not signed by Twilio
    assert page.post(query, data=form, headers=sign(f"{URL}{query}", form)).status_code == 204
    assert watched(page, got)["events"][-1]["note"].startswith("Nobody picked up. If your phone is on Do Not Disturb")


def test_a_guessed_watch_link_shows_nothing(page):
    assert page.get("/api/judge/watch/guess").status_code == 404


def test_a_silent_call_is_ended(page, monkeypatch):
    monkeypatch.setattr(server, "QUIET_FOR", 0.3)
    with page.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        heard = []
        for _ in range(2):
            ws.send_text(json.dumps({"type": "info", "name": "agentSpeaking", "value": "off"}))
            heard.append(json.loads(ws.receive_text())["token"].strip())
        assert heard == [server.STILL_THERE, server.LEAVING]
        assert json.loads(ws.receive_text())["type"] == "end"


def test_only_what_was_spoken_is_shown():
    f = feeds.Feed("browser")
    f.says("Here it is, nice and slow, so you can check it.")
    f.says("I am worried about noise.")
    shown = lambda: [e["text"] for e in f.events if e["kind"] == "say"]
    f.spoken("Here it is")  # Twilio reports the words up to a cut-in as well
    f.cut_in("Here it is")
    assert shown() == ["Here it is, nice and slow, so you can check it."]
    f.says("Right so.")
    f.spoken("Right so.")
    f.says("One more thing.")
    f.says("It closes soon.")
    f.hears("Go on.", True)
    assert shown()[1:] == ["Right so.", "One more thing.", "It closes soon.", "Go on."]


def test_a_restart_does_not_reset_the_ai_stop(monkeypatch, tmp_path):
    import spend

    monkeypatch.setattr(spend, "FILE", tmp_path / "none.jsonl")
    monkeypatch.setitem(spend.GOOGLE, "eur", 1.01)
    assert not spend.Meter().allowed()


def test_on_the_hosted_server_nothing_said_is_written_down(page, monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(server, "HOSTED", True)
    with page.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        ws.send_text(json.dumps({"type": "prompt", "voicePrompt": "My secret worry.", "last": True}))
        ws.receive_text()
    time.sleep(0.2)
    printed = capsys.readouterr().out
    assert not list(tmp_path.glob("call-*")) and "secret" not in printed
    assert json.loads(printed.strip().splitlines()[-1])["turns"] == 1


@pytest.mark.parametrize("phone", ["+1 415 555 0123", "+16045550123"])
def test_us_and_canadian_phones_are_told_to_ring_in(page, twilio, phone):
    """Twilio refuses +1 numbers from an account without a registered business (30 Dec 2026)."""
    reply = ring(page, phone)
    assert reply.status_code == 422 and "Ring it instead" in reply.json()["detail"] and not twilio.rung


def dialled(page, keys, wait=0.2):
    """Someone rings the line and keys these in. Returns what the line said back."""
    with page.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        ws.send_text(json.dumps({"type": "setup", "callSid": "CA1", "customParameters": {"hello": "Hello.", "dialled": "yes"}}))
        for key in keys:
            ws.send_text(json.dumps({"type": "dtmf", "digit": key}))
        said = json.loads(ws.receive_text())["token"].strip()
        ws.send_text(json.dumps({"type": "prompt", "voicePrompt": "Go on.", "last": True}))
        while not json.loads(ws.receive_text())["last"]:
            pass
        time.sleep(wait)
    return said


def test_ringing_in_with_the_four_numbers_shows_the_call_on_the_page(page, twilio):
    got = page.post("/api/judge/dial", headers=SITE).json()
    assert len(got["pin"]) == 4
    assert dialled(page, got["pin"]) == server.FOUND_PAGE
    seen = watched(page, got)
    assert seen["over"] and any("Go on." == e.get("text") for e in seen["events"])
    assert dialled(page, got["pin"]) == server.NO_PAGE  # the numbers work once


def test_wrong_numbers_still_get_the_call(page, twilio):
    assert dialled(page, "0000") == server.NO_PAGE


def test_two_pages_never_share_numbers(page, twilio, monkeypatch):
    monkeypatch.setattr(feeds, "FEEDS", feeds.FEEDS)
    pins = [page.post("/api/judge/dial", headers=SITE).json()["pin"] for _ in range(40)]
    assert len(set(pins)) == 40


def test_the_line_asks_for_the_numbers_when_someone_rings_in(page, twilio):
    said = voice(page, {"CallSid": "CA1", "Direction": "inbound", "From": PHONE}).text
    assert "key in the four numbers" in said and 'name="dialled"' in said


def test_a_voicemail_is_hung_up_on_and_explained(page, twilio):
    """Faith's phone was on Do Not Disturb, so her voicemail answered and the page said "You picked up"."""
    got = ring(page).json()
    with page.websocket_connect("/relay", headers=sign("wss://calls.test/relay", {})) as ws:
        ws.send_text(json.dumps({"type": "setup", "callSid": "CA1", "customParameters": {"watch": got["watch"], "hello": "Hello."}}))
        ws.send_text(json.dumps({"type": "prompt", "voicePrompt": "The person you are calling is not available. Please leave a message after the tone.", "last": True}))
        assert json.loads(ws.receive_text())["type"] == "end"  # and not a word said to it
    assert "Do Not Disturb" in watched(page, got)["events"][-1]["note"]
