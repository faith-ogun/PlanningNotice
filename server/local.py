"""Run the judges' page on this computer, with real calls.

    python3 server/local.py            # then, in another window: npm --prefix web run dev

Open http://localhost:5173/#/judge. Calls cost what they cost on the website, with the same limits.
"""

from __future__ import annotations

import os
import subprocess
import time

from dotenv import load_dotenv

import keys
import rehearse
import ring


def main() -> None:
    load_dotenv(ring.HERE / ".env")
    keys.load()
    client, app_sid = rehearse.twilio()
    os.environ["TWIML_APP_SID"] = app_sid
    running: list[subprocess.Popen] = []
    try:
        url = ring.start(running)
        client.applications(app_sid).update(voice_url=f"{url}/voice", voice_method="POST")
        print("Ready: http://localhost:5173/#/judge   (Ctrl+C stops it)", flush=True)
        while all(p.poll() is None for p in running):
            time.sleep(1)
    except KeyboardInterrupt:
        pass
    finally:
        for process in reversed(running):
            process.terminate()


if __name__ == "__main__":
    main()
