"""Count every AI call and stop at a cap in euro, for one phone call and for the day."""

from __future__ import annotations

import json
import os
import pathlib
import time

# Euro per token. Hydrogen: Google's Cloud Billing Catalog, read 2 Dec 2026. 3.7 Flash: Google's pricing page, read
# 30 Dec 2026, its price outside the global endpoint from 1 Jan 2027 (half that until then), at the same euro rate.
# Models without a line here are charged at the dearest price, so the cap can only stop too early, never too late.
PRICES = {
    "gemini-4-hydrogen": {"input": 1.365e-6, "cached": 0.068e-6, "output": 6.829e-6},
    "gemini-3.7-flash": {"input": 1.502e-6, "cached": 0.151e-6, "output": 7.508e-6},
}
DEAREST = {"input": 2.731e-6, "cached": 0.136e-6, "output": 13.658e-6}
FILE = pathlib.Path(__file__).resolve().parent / "logs" / "spend.jsonl"


def cost(model: str, usage: dict) -> float:
    price = PRICES.get(model, DEAREST)
    cached = usage.get("cachedContentTokenCount", 0)
    fresh = usage.get("promptTokenCount", 0) + usage.get("toolUsePromptTokenCount", 0) - cached
    written = usage.get("candidatesTokenCount", 0) + usage.get("thoughtsTokenCount", 0)
    return fresh * price["input"] + cached * price["cached"] + written * price["output"]


class Meter:
    def __init__(self) -> None:
        self.call_cap = float(os.environ.get("MAX_EUR_PER_CALL", "0.20"))
        self.day_cap = float(os.environ.get("MAX_EUR_PER_DAY", "1.00"))
        self.spent = 0.0
        self.calls = 0

    @staticmethod
    def today() -> float:
        if not FILE.exists():
            return 0.0
        day = time.strftime("%Y-%m-%d")
        return sum(r["eur"] for r in map(json.loads, FILE.read_text().splitlines()) if r["day"] == day)

    def allowed(self) -> bool:
        return self.spent < self.call_cap and self.today() < self.day_cap

    def add(self, model: str, usage: dict) -> float:
        eur = cost(model, usage)
        self.spent += eur
        self.calls += 1
        FILE.parent.mkdir(exist_ok=True)
        with FILE.open("a") as f:
            f.write(json.dumps({"day": time.strftime("%Y-%m-%d"), "model": model, "eur": round(eur, 7), "usage": usage}) + "\n")
        return eur
