"""Keep the Twilio details in Google Secret Manager, so they are never written to a file.

    python3 server/keys.py     # paste each value once; nothing you paste is shown

ring.py reads them back when it needs them. Without SECRETS_PROJECT, server/.env is used instead.
"""

from __future__ import annotations

import getpass
import os
import pathlib
import re
import subprocess
import sys

from dotenv import load_dotenv

HERE = pathlib.Path(__file__).resolve().parent
# setting: (name in Secret Manager, what to ask for, what a right value looks like)
SECRETS = {
    "TWILIO_ACCOUNT_SID": ("twilio-account-sid", "Account SID (starts with AC)", r"AC[0-9a-f]{32}"),
    "TWILIO_AUTH_TOKEN": ("twilio-auth-token", "Auth Token", r"[0-9a-f]{32}"),
    "TEST_PHONE": ("test-phone", "Your mobile, with the country code (+353...)", r"\+[1-9]\d{7,14}"),
}


# made and saved by rehearse.py, never typed in
MADE = {"TWILIO_API_KEY": "twilio-api-key", "TWILIO_API_SECRET": "twilio-api-secret"}


def gcloud(*args: str, value: str | None = None) -> subprocess.CompletedProcess:
    project = os.environ["SECRETS_PROJECT"]
    return subprocess.run(["gcloud", "secrets", *args, f"--project={project}", "--quiet"], input=value, capture_output=True, text=True)


def load() -> None:
    """Fill in any setting that is still blank from Secret Manager."""
    if not os.environ.get("SECRETS_PROJECT"):
        return
    for setting, name in {**{k: v[0] for k, v in SECRETS.items()}, **MADE}.items():
        if not os.environ.get(setting):
            found = gcloud("versions", "access", "latest", f"--secret={name}")
            if found.returncode == 0:
                os.environ[setting] = found.stdout.strip()


def clean(setting: str, typed: str) -> str | None:
    value = re.sub(r"[\s()-]", "", typed)
    if setting == "TEST_PHONE":
        value = re.sub(r"^00", "+", value)
        value = re.sub(r"^\+3530", "+353", value)  # +353 (0)87... is written with a 0 that is not dialled
    return value if re.fullmatch(SECRETS[setting][2], value) else None


def save(name: str, value: str) -> None:
    exists = gcloud("describe", name).returncode == 0
    args = ("versions", "add", name) if exists else ("create", name, "--replication-policy=automatic")
    done = gcloud(*args, "--data-file=-", value=value)
    if done.returncode:
        sys.exit(f"Google did not save {name}: {done.stderr.strip()}")


def main() -> None:
    load_dotenv(HERE / ".env")
    if not os.environ.get("SECRETS_PROJECT"):
        sys.exit("Set SECRETS_PROJECT in server/.env to your Google Cloud project first.")
    print("Paste each value and press Enter. You will not see it appear. Press Enter alone to skip one.\n")
    for setting, (name, label, _) in SECRETS.items():
        while typed := getpass.getpass(f"{label}: "):
            if value := clean(setting, typed):
                save(name, value)
                print("  Saved.")
                break
            print("  That doesn't look right. Copy it again and paste it here.")
        else:
            print("  Skipped.")


if __name__ == "__main__":
    main()
