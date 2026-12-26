# The call server

Twilio rings the resident. ConversationRelay hears and speaks. This server decides what is said.

Fixed code answers what must never be wrong: the fee, the closing date, card details, who is calling. An AI model (Gemini on Vertex AI) answers open questions and writes the letter. The code checks every sentence the model writes before it is spoken:

- **Numbers** must be on the council's record with the same unit, in figures or in words. Otherwise the line says it won't guess.
- **Reassurances** nobody can stand over ("you won't hear it") are not spoken.
- **Health details** are kept out of the letter, because the council's form does not allow them and says the letter would be invalid.
- **Nobody is made to object.** The letter only objects if the caller said so.

The caller is never left in silence. If the model is slow, a second request runs beside the first, a short holding line plays after 1.2 seconds, and after 3 seconds the code answers by itself (`backup.py`), letter included.

On the phone, it keeps track of which facts the caller heard before they cut in, joins the two halves of a sentence they were still finishing, and ignores its own echo on speaker. Every AI call is counted in euro, with a cap for each phone call and for the day.

## Run it

You need Python 3.12 or later, [ngrok](https://ngrok.com) signed in, and an upgraded Twilio account.

```bash
pip install -r server/requirements.txt
cp server/.env.example server/.env    # fill it in, or set SECRETS_PROJECT
python3 server/keys.py                # optional: keeps the values in Google Secret Manager
python3 -m pytest -q server/tests     # no phone, no cost
python3 server/talk.py                # talk to it by typing: no phone, a cent or so of AI
python3 server/ring.py                # shows the price, rings after you type yes
python3 server/ring.py +14155550123   # rings another number instead
```

Requests that Twilio did not sign are refused. Call logs stay in `server/logs/` and never hold phone numbers.
