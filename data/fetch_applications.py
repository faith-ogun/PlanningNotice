"""Download the past year of Irish planning applications for the PlanningNotice map.

Source: National Planning Applications (data.gov.ie, Department of Housing, Local
Government and Heritage), CC BY 4.0, served as an ArcGIS FeatureServer.

Applicant names and addresses are never requested: PlanningNotice describes the
building, never the person.

Usage:
    python3 data/fetch_applications.py            # writes web/public/data/applications.json
    python3 data/fetch_applications.py --days 365
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import pathlib
import re
import sys
import urllib.parse
import urllib.request

SERVICE = (
    "https://services.arcgis.com/NzlPQPKn5QF9v2US/arcgis/rest/services/"
    "IrishPlanningApplications/FeatureServer/0/query"
)
# Deliberately excludes ApplicantForename, ApplicantSurname and ApplicantAddress.
FIELDS = [
    "OBJECTID",
    "PlanningAuthority",
    "ApplicationNumber",
    "DevelopmentDescription",
    "ReceivedDate",
    "NumResidentialUnits",
    "ApplicationStatus",
    "Decision",
]
CATEGORIES = ["homes", "wind", "solar", "battery", "datacentre", "other"]
OUT = pathlib.Path(__file__).resolve().parent.parent / "web" / "public" / "data" / "applications.json"

UNITS = re.compile(
    r"(\d{1,4})\s*(?:no\.?\s*)?(?:residential units|dwellings|dwelling houses|houses|apartments|homes|residential dwellings)"
)


def units(description: str, declared: int | None) -> int:
    found = [int(n) for n in UNITS.findall(description)]
    return max([declared or 0, *found])


def category(description: str, declared_units: int | None) -> str:
    d = description.lower()
    if re.search(r"data ?cent|data hall|data storage", d):
        return "datacentre"
    if re.search(r"wind turbine|wind farm|wind energy", d):
        return "wind"
    if re.search(r"battery energy storage|\bbess\b|battery storage", d):
        return "battery"
    if re.search(r"solar farm|solar pv farm|ground[- ]mounted", d):
        return "solar"
    if units(d, declared_units) >= 5:
        return "homes"
    return "other"


def fetch(since: dt.date) -> list[dict]:
    rows: list[dict] = []
    offset = 0
    while True:
        query = urllib.parse.urlencode(
            {
                "where": f"ReceivedDate >= DATE '{since.isoformat()}'",
                "outFields": ",".join(FIELDS),
                "returnGeometry": "true",
                "outSR": "4326",
                "geometryPrecision": "5",
                "orderByFields": "OBJECTID",
                "resultOffset": offset,
                "resultRecordCount": 2000,
                "f": "json",
            }
        )
        with urllib.request.urlopen(f"{SERVICE}?{query}", timeout=120) as response:
            page = json.load(response)
        if "error" in page:
            raise SystemExit(f"Service error: {page['error']}")
        features = page.get("features", [])
        for f in features:
            geometry = f.get("geometry") or {}
            if geometry.get("x") is None:
                continue
            rows.append({**f["attributes"], "lon": geometry["x"], "lat": geometry["y"]})
        print(f"  {offset + len(features):>6} read", file=sys.stderr)
        if len(features) < 2000 and not page.get("exceededTransferLimit"):
            return rows
        offset += len(features)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--days", type=int, default=365)
    args = parser.parse_args()

    today = dt.date.today()
    since = today - dt.timedelta(days=args.days)
    print(f"Fetching applications received since {since}", file=sys.stderr)
    rows = fetch(since)

    authorities = sorted({(r["PlanningAuthority"] or "").strip() for r in rows})
    statuses = sorted({(r["ApplicationStatus"] or "").strip() for r in rows})
    a_index = {a: i for i, a in enumerate(authorities)}
    s_index = {s: i for i, s in enumerate(statuses)}

    packed = []
    counts = {c: 0 for c in CATEGORIES}
    newest: dict[str, int] = {}
    for r in rows:
        description = r["DevelopmentDescription"] or ""
        cat = category(description, r["NumResidentialUnits"])
        counts[cat] += 1
        received = dt.datetime.fromtimestamp(r["ReceivedDate"] / 1000, dt.timezone.utc).date()
        day = int(received.strftime("%Y%m%d"))
        authority = (r["PlanningAuthority"] or "").strip()
        newest[authority] = max(newest.get(authority, 0), day)
        # OBJECTID is only this snapshot's row key: the register renumbers every
        # record when it is reloaded, so the site looks records up by council and
        # application number, never by OBJECTID.
        packed.append(
            [
                r["OBJECTID"],
                round(r["lon"], 5),
                round(r["lat"], 5),
                CATEGORIES.index(cat),
                day,
                a_index[authority],
                s_index[(r["ApplicationStatus"] or "").strip()],
                (r["ApplicationNumber"] or "").strip(),
                units(description, r["NumResidentialUnits"]),
            ]
        )

    payload = {
        "meta": {
            "source": "National Planning Applications, data.gov.ie (Department of Housing, Local Government and Heritage)",
            "licence": "CC BY 4.0",
            "service": SERVICE.rsplit("/query", 1)[0],
            "fetched": today.isoformat(),
            "since": since.isoformat(),
            "count": len(packed),
            "byCategory": counts,
            "newestByAuthority": newest,
            "columns": ["id", "lon", "lat", "cat", "received", "authority", "status", "ref", "units"],
        },
        "categories": CATEGORIES,
        "authorities": authorities,
        "statuses": statuses,
        "rows": packed,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, separators=(",", ":")))
    size = OUT.stat().st_size / 1e6
    print(f"Wrote {len(packed)} applications ({size:.1f} MB) to {OUT}", file=sys.stderr)
    print(json.dumps(counts), file=sys.stderr)


if __name__ == "__main__":
    main()
