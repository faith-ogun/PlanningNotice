import subprocess

import pytest

import keys


@pytest.mark.parametrize(
    "setting, typed, kept",
    [
        ("TEST_PHONE", "+353 87 123 4567", "+353871234567"),
        ("TEST_PHONE", "+353 (0)87 123 4567", "+353871234567"),
        ("TEST_PHONE", "00353871234567", "+353871234567"),
        ("TEST_PHONE", "0871234567", None),
        ("TWILIO_ACCOUNT_SID", " AC" + "0" * 32 + "\n", "AC" + "0" * 32),
        ("TWILIO_ACCOUNT_SID", "0" * 32, None),
        ("TWILIO_AUTH_TOKEN", "python3 server/keys.py", None),
    ],
)
def test_pasted_values_are_checked(setting, typed, kept):
    assert keys.clean(setting, typed) == kept


def test_blank_settings_come_from_secret_manager(monkeypatch):
    asked = []

    def run(command, **_):
        asked.append(command)
        return subprocess.CompletedProcess(command, 0, stdout="from-google\n", stderr="")

    monkeypatch.setattr(subprocess, "run", run)
    monkeypatch.setenv("SECRETS_PROJECT", "some-project")
    monkeypatch.setenv("TWILIO_ACCOUNT_SID", "already-set")
    monkeypatch.setenv("TWILIO_AUTH_TOKEN", "")
    monkeypatch.setenv("TEST_PHONE", "")
    monkeypatch.setenv("TWILIO_API_KEY", "k")
    monkeypatch.setenv("TWILIO_API_SECRET", "s")
    keys.load()
    import os

    assert (os.environ["TWILIO_ACCOUNT_SID"], os.environ["TWILIO_AUTH_TOKEN"]) == ("already-set", "from-google")
    assert len(asked) == 2 and all("--project=some-project" in c for c in asked)


def test_a_value_is_never_put_on_the_command_line(monkeypatch):
    seen = []

    def run(command, input=None, **_):
        seen.append((command, input))
        return subprocess.CompletedProcess(command, 0 if "describe" not in command else 1, stdout="", stderr="")

    monkeypatch.setattr(subprocess, "run", run)
    monkeypatch.setenv("SECRETS_PROJECT", "some-project")
    keys.save("twilio-auth-token", "sensitive")
    assert seen[-1][1] == "sensitive" and all("sensitive" not in " ".join(c) for c, _ in seen)
