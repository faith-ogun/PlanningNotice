"""Read one application from Ireland's open planning register, and check what may be said about it.

Applicant names and addresses are never requested: PlanningNotice describes the building, never the person.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

import httpx

SERVICE = (
    "https://services.arcgis.com/NzlPQPKn5QF9v2US/arcgis/rest/services/"
    "IrishPlanningApplications/FeatureServer/0/query"
)
FIELDS = "PlanningAuthority,ApplicationNumber,DevelopmentDescription,ApplicationStatus,Decision,ReceivedDate,DecisionDueDate,LinkAppDetails"


@dataclass(frozen=True)
class Application:
    council: str
    number: str
    description: str
    status: str
    tip_height_m: float | None = None
    cable_m: int | None = None
    cable_road: str | None = None
    entrance_road: str | None = None

    @property
    def is_turbine(self) -> bool:
        return bool(re.search(r"wind (turbine|energy converter)", self.description, re.I))


def parse(attributes: dict) -> Application:
    text = attributes.get("DevelopmentDescription") or ""
    tip = re.search(r"tip height of\s*([\d.]+)\s*m\b", text, re.I)
    cable = re.search(r"([\d,]+)\s*m of (?:UGC|underground cable)\D{0,20}(?:within|in|under) the ([LRN]\d+)", text, re.I)
    entrance = re.search(r"entrance (?:from|off|onto) the ([LRN]\d+)", text, re.I)
    return Application(
        council=attributes["PlanningAuthority"],
        number=attributes["ApplicationNumber"],
        description=text,
        status=attributes.get("ApplicationStatus") or "",
        tip_height_m=float(tip.group(1)) if tip else None,
        cable_m=int(cable.group(1).replace(",", "")) if cable else None,
        cable_road=cable.group(2).upper() if cable else None,
        entrance_road=entrance.group(1).upper() if entrance else None,
    )


def fetch(council: str, number: str) -> Application:
    """Look up by council and number together: the same number exists in many councils."""
    quote = lambda s: s.replace("'", "''")
    params = {
        "where": f"PlanningAuthority='{quote(council)}' AND ApplicationNumber='{quote(number)}'",
        "outFields": FIELDS,
        "returnGeometry": "false",
        "f": "json",
    }
    response = httpx.get(SERVICE, params=params, timeout=15)
    response.raise_for_status()
    features = response.json().get("features", [])
    if len(features) != 1:
        raise LookupError(f"{council} {number}: expected 1 record, found {len(features)}")
    return parse(features[0]["attributes"])


def spoken_digits(code: str) -> str:
    """L7135 -> 'L 7 1 3 5', so the voice reads a road or reference one character at a time."""
    return " ".join(code)


UNITS = {
    "m²": "m2", "square metres": "m2", "metres": "m", "metre": "m", "m": "m", "km": "km", "kilometres": "km",
    "hectares": "ha", "hectare": "ha", "ha": "ha", "mw": "mw", "megawatts": "mw", "kv": "kv",
    "years": "year", "year": "year", "months": "month", "month": "month", "weeks": "week", "week": "week",
    "days": "day", "day": "day", "euro": "euro", "homes": "home", "houses": "home",
}
UNIT = "|".join(sorted(UNITS, key=len, reverse=True))
QUANTITY = re.compile(rf"\b([LRN]?)(\d[\d,]*(?:\.\d+)?)(?:[\s-]*({UNIT})(?![a-z²]))?", re.I)


def quantities(text: str) -> set[tuple[str, str]]:
    """Every number with what it measures: ('168.9', 'm'), ('7135', 'road L'), ('2660613', '')."""
    found = set()
    for road, number, unit in QUANTITY.findall(text):
        number = number.rstrip(",").replace(",", "")
        found.add((number, f"road {road.upper()}" if road else UNITS.get(unit.lower(), "")))
    return found


def unsupported_numbers(line: str, app: Application) -> list[str]:
    """Numbers in a line that the council's record does not hold. Anything returned here must not be spoken.

    A number must match together with its unit, so '12.33 hectares' never allows '12 days'. This does not
    check that the number is attached to the right thing: '985 metres tall' would pass, since 985 metres
    of cable is on the record. Lines are built from named facts for that reason.
    """
    held = quantities(f"{app.number} {app.description}")
    held |= {(str(round(float(n))), unit) for n, unit in held if "." in n and unit}  # 168.9 m may be said as 169
    joined = re.sub(r"(?<=\b[LRN0-9]) (?=[0-9]\b)", "", line)  # 'L 7 1 3 5' -> 'L7135'
    return sorted(n for n, unit in quantities(joined) - held)
