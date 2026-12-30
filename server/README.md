# The call server

Twilio rings the resident. ConversationRelay hears and speaks. This server decides what is said.

Fixed code answers what must never be wrong (the fee, the closing date, card details, who is calling) and what must never be slow: taking a worry down and offering to write to the council. AI models (Gemini on Vertex AI) answer open questions and write the letter. The code checks every sentence the model writes before it is spoken:

- **Numbers** must be on the council's record with the same unit, in figures or in words. Otherwise the line says it won't guess.
- **Reassurances** nobody can stand over ("you won't hear it") are not spoken.
- **Health details** are kept out of the letter, because the council's form does not allow them and says the letter would be invalid.
- **Nobody is made to object.** The letter only objects if the caller said so.
- **Nothing is guessed.** A worry the caller never spoke of is taken out of the letter.

The caller is not left in silence. The AI begins its answer on the words so far, while Twilio is still making sure the caller has finished, and that answer is used only if not one word changes. If a model is slow, a different one races it; after 0.9 seconds a short holding line plays, and after 2.4 the code answers by itself (`backup.py`), letter included.

On the phone, it keeps track of which facts the caller heard before they cut in, joins the two halves of a sentence they were still finishing, waits a little longer when a sentence stops on a word like "the", gives way to someone who has just cut in (no filler lines, and time to finish a thought that starts with one word), offers to go back to a letter that was cut off, and ignores its own echo on speaker. Every AI call is counted in euro, with a cap for each phone call and for the day.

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

### The judges' page

`#/judge` on the website gives anyone the call three ways: in the browser, by ringing the line and keying in four digits from the page, or by being rung (not US or Canadian phones: Twilio lets only registered businesses ring those from abroad). The transcript, the facts with the field each came from, and the letter appear on the page as they are spoken (`feed.py`).

Because the page is public, every way in goes through the limits in `judge.py`: a daily limit in dollars, 3 calls a day for a number, a balance it never goes below, a price check on each number before it rings, 4 minutes a call, and a goodbye when nobody speaks. The counts come from Twilio's own list of the day's calls, so a restart cannot reset them and no phone number is stored. Each call has its own code word, shown on the page and said in the first sentence.

```bash
python3 server/local.py               # the call server, reachable by Twilio
npm --prefix web run dev              # then open http://localhost:5173/#/judge
```

It is live at [planningnotice.web.app/#/judge](https://planningnotice.web.app/#/judge). The server runs on Google Cloud Run from this folder's `Dockerfile`, with one instance, because the page follows a call held in memory. There, nothing anyone says is written to a file or a log. `gcloud run deploy planningnotice-line --source server --region europe-west1` puts a new version up with the same settings.

### Rehearse with a recorded caller

`rehearse.py` rings the line with nobody on the phone. A hidden Chrome plays recorded lines through Twilio's browser calling, takes turns, cuts in, pauses mid-sentence and can add speakerphone echo. It prints what each side said and the silence the caller really heard, measured in the recording. It costs about $0.074 a minute and will not start a run that could take the total past `--max-usd`. The recorded voice is the Mac's own, so it runs on a Mac.

```bash
npm --prefix server/rehearsal install
python3 server/rehearse.py --only news    # one short call
```

Requests that Twilio did not sign are refused. Call logs stay in `server/logs/` and never hold phone numbers.
