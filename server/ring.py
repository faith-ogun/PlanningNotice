"""Place one test call from this computer.

    python3 server/ring.py                  # rings the saved test phone
    python3 server/ring.py +14155550123     # rings this number instead; only ring people who said yes

It starts the call server and a tunnel to it, checks that both work, asks Twilio for the exact price, and
rings only after you type yes. Everything before that yes is free. It stops both when the call ends.
"""

from __future__ import annotations

import os
import pathlib
import subprocess
import sys
import time

import httpx
from dotenv import load_dotenv
from twilio.base.exceptions import TwilioRestException
from twilio.rest import Client

import keys

HERE = pathlib.Path(__file__).resolve().parent
PORT = 8765
RELAY_PER_MIN = 0.07  # ConversationRelay, twilio.com/en-us/voice/pricing/us, read 26 Dec 2026
MAX_MINUTES = 3
MAX_COST = 0.75  # US dollars for one call, at worst
NEEDED = ("TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_NUMBER", "TEST_PHONE")


def wait_for(check, seconds: int, problem: str):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        try:
            if found := check():
                return found
        except (httpx.HTTPError, KeyError, IndexError, ValueError):
            pass  # still starting: the tunnel answers with a web page until the server is up
        time.sleep(0.5)
    sys.exit(problem)


def tunnel_url() -> str:
    for t in httpx.get("http://127.0.0.1:4040/api/tunnels", timeout=2).json()["tunnels"]:
        if t["config"]["addr"].endswith(f":{PORT}") and t["public_url"].startswith("https://"):
            return t["public_url"]
    return ""


def worst_cost(per_minute: float) -> float:
    return (per_minute + RELAY_PER_MIN) * MAX_MINUTES


def start(running: list[subprocess.Popen]) -> str:
    """Start the tunnel and the call server, and return the address that reaches them."""
    running.append(subprocess.Popen(["ngrok", "http", str(PORT), "--log=false"], stdout=subprocess.DEVNULL))
    url = wait_for(tunnel_url, 15, "The tunnel did not start. Nothing was spent.")
    server = [sys.executable, "-m", "uvicorn", "app:app", "--port", str(PORT), "--log-level", "warning"]
    running.append(subprocess.Popen(server, cwd=HERE, env={**os.environ, "PUBLIC_URL": url}))
    reach = lambda: httpx.get(f"{url}/health", timeout=5).json().get("ok")
    wait_for(reach, 20, "The call server could not be reached. Nothing was spent.")
    print("The call server is running and Twilio can reach it.")
    return url


def ring(client: Client, url: str) -> None:
    sender, phone = os.environ["TWILIO_NUMBER"], os.environ["TEST_PHONE"]
    price = client.pricing.v2.voice.numbers(phone).fetch(origination_number=sender)
    per_minute = max(float(p["current_price"]) for p in price.outbound_call_prices)
    worst = worst_cost(per_minute)
    print(f"\nPrice to {price.country}: ${per_minute:.4f} a minute, plus ${RELAY_PER_MIN:.2f} for ConversationRelay.")
    print(f"The call is cut off at {MAX_MINUTES} minutes, so it costs ${worst:.2f} at most.")
    print(f"Twilio balance: ${float(client.balance.fetch().balance):.2f}")
    if worst > MAX_COST:
        sys.exit(f"That is over the ${MAX_COST:.2f} limit, so it will not ring.")
    print(f"Ringing the number that ends in {phone[-3:]}.")
    if input("\nRing it now? Type yes: ").strip().lower() != "yes":
        sys.exit("Not rung. Nothing was spent.")
    call = client.calls.create(to=phone, from_=sender, url=f"{url}/voice", time_limit=MAX_MINUTES * 60, timeout=25)
    print("Ringing. Leave this window open until the call ends.")
    while (call := client.calls(call.sid).fetch()).status in ("queued", "initiated", "ringing", "in-progress"):
        time.sleep(2)
    print(f"Finished: {call.status}, {call.duration} seconds.")


def main() -> None:
    load_dotenv(HERE / ".env")
    keys.load()
    if len(sys.argv) > 1:
        chosen = keys.clean("TEST_PHONE", " ".join(sys.argv[1:]))
        if not chosen:
            sys.exit("Write the number with its country code, like +14155550123 or +353871234567.")
        os.environ["TEST_PHONE"] = chosen
    if missing := [k for k in NEEDED if not os.environ.get(k)]:
        sys.exit(f"Missing: {', '.join(missing)}. Add them with: python3 server/keys.py")
    running: list[subprocess.Popen] = []
    try:
        url = start(running)
        ring(Client(os.environ["TWILIO_ACCOUNT_SID"], os.environ["TWILIO_AUTH_TOKEN"]), url)
    except TwilioRestException as error:
        sys.exit(f"Twilio said no ({error.code}): {error.msg}")
    finally:
        for process in reversed(running):
            process.terminate()


if __name__ == "__main__":
    main()
