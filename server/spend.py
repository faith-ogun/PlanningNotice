"""Count every AI call and stop at a cap in euro, for one phone call and for the day."""

from __future__ import annotations

import json
import os
import pathlib
import time
from datetime import datetime, timedelta, timezone

import httpx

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


GOOGLE = {"eur": 0.0}  # today's use by Google's own meter, kept up to date on the hosted server


def google_today(project: str, token: str) -> float:
    """What Google has counted for this project since midnight UTC, on every machine, at list price."""
    now = datetime.now(timezone.utc)
    midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
    params = {
        "filter": 'metric.type="aiplatform.googleapis.com/publisher/online_serving/token_count"',
        "interval.startTime": midnight.isoformat(),
        "interval.endTime": (now.replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)).isoformat(),
        "aggregation.alignmentPeriod": "3600s",
        "aggregation.perSeriesAligner": "ALIGN_SUM",
        "aggregation.crossSeriesReducer": "REDUCE_SUM",
        "aggregation.groupByFields": ["metric.label.type", "resource.label.model_user_id"],
    }
    reply = httpx.get(f"https://monitoring.googleapis.com/v3/projects/{project}/timeSeries", params=params, headers={"Authorization": f"Bearer {token}"}, timeout=20)
    reply.raise_for_status()
    eur = 0.0
    for series in reply.json().get("timeSeries", []):
        price = PRICES.get(series["resource"]["labels"].get("model_user_id", ""), DEAREST)
        kind = "output" if series["metric"]["labels"].get("type") == "output" else "input"
        for point in series["points"]:
            if datetime.fromisoformat(point["interval"]["endTime"].replace("Z", "+00:00")) > midnight:
                eur += float(point["value"].get("int64Value", 0)) * price[kind]
    return eur


class Meter:
    def __init__(self) -> None:
        self.call_cap = float(os.environ.get("MAX_EUR_PER_CALL", "0.20"))
        self.day_cap = float(os.environ.get("MAX_EUR_PER_DAY", "1.00"))
        self.spent = 0.0
        self.calls = 0

    @staticmethod
    def today() -> float:
        day = time.strftime("%Y-%m-%d")
        counted = sum(r["eur"] for r in map(json.loads, FILE.read_text().splitlines()) if r["day"] == day) if FILE.exists() else 0.0
        return max(counted, GOOGLE["eur"])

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
