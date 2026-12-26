# The call server

Twilio rings the resident. ConversationRelay hears and speaks. This server decides what is said.

This first version has no AI model. It reads one real application from Ireland's open planning register and tests three things on a real phone:

- **Being cut off.** It keeps track of which facts the caller heard, and comes back to the ones they missed.
- **Waiting.** ConversationRelay's turn detection tells a pause to think from the end of a turn.
- **Never saying a wrong number.** Every number must be on the council's record, with the same unit, before it is spoken.

## Run it

You need Python 3.12 or later, [ngrok](https://ngrok.com) signed in, and an upgraded Twilio account.

```bash
pip install -r server/requirements.txt
cp server/.env.example server/.env    # fill it in, or set SECRETS_PROJECT
python3 server/keys.py                # optional: keeps the values in Google Secret Manager
python3 -m pytest -q server/tests     # no phone, no cost
python3 server/ring.py                # shows the price, rings after you type yes
```

Requests that Twilio did not sign are refused. Call logs stay in `server/logs/` and never hold phone numbers.
