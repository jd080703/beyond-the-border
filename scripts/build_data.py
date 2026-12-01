from __future__ import annotations

import itertools
import json
import re
import unicodedata
from pathlib import Path

import pandas as pd


SOURCE = Path("/Users/jessicading/Downloads/dwrap_index.xlsx")
OUTPUT = Path(__file__).resolve().parents[1] / "data" / "dwrap.json"
GEO_SOURCE = Path(__file__).resolve().parents[1] / "data" / "world-simplified.geojson"

FIELDS = [
    ("access", "Access", "access_icw"),
    ("services", "Services", "services_icw"),
    ("livelihoods", "Livelihoods", "livelihoods_icw"),
    ("movement", "Movement", "movement_icw"),
    ("participation", "Participation", "participation_icw"),
]
FOCUS = ("Finland", "Namibia")
MAP_ALIASES = {
    "Bahamas": "The Bahamas",
    "Cape Verde": "Cabo Verde",
    "Cote d'Ivoire": "Ivory Coast",
    "St. Kitts and Nevis": "Saint Kitts and Nevis",
    "St. Lucia": "Saint Lucia",
    "St. Vincent and the Grenadines": "Saint Vincent and the Grenadines",
    "State of Palestine": "Palestine",
    "Tanzania": "United Republic of Tanzania",
    "Türkiye": "Turkey",
}


def number(value: float, digits: int = 9) -> float:
    return round(float(value), digits)


def normalize(value: str) -> str:
    value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", value.lower()).strip()


data = pd.read_excel(SOURCE, sheet_name="Sheet1")
countries = data.loc[data["ccode"] < 998].copy()
latest = countries.loc[countries["year"] == 2022].sort_values("country").reset_index(drop=True)
geo = json.loads(GEO_SOURCE.read_text(encoding="utf-8"))
geo_names = {normalize(feature["properties"]["name"]): feature["properties"]["name"] for feature in geo["features"]}


def map_key(country: str):
    requested = MAP_ALIASES.get(country, country)
    return geo_names.get(normalize(requested))

records = []
for idx, row in latest.iterrows():
    records.append(
        {
            "id": int(idx),
            "name": row["country"],
            "code": row["stateabb"],
            "mapKey": map_key(row["country"]),
            "policy": None if pd.isna(row["policy"]) else str(row["policy"]),
            "total": number(row["dwrap_icw"]),
            "scores": {key: number(row[column]) for key, _, column in FIELDS},
            "movementCodes": {
                "move": int(row["move"]),
                "move_cond": int(row["move_cond"]),
                "camp": int(row["camp"]),
                "docs": int(row["docs"]),
                "docs_fee": int(row["docs_fee"]),
            },
        }
    )

pairs = []
for left, right in itertools.combinations(records, 2):
    gaps = {key: abs(left["scores"][key] - right["scores"][key]) for key, _, _ in FIELDS}
    largest_field = max(gaps, key=gaps.get)
    pairs.append(
        {
            "a": left["id"],
            "b": right["id"],
            "overallGap": number(abs(left["total"] - right["total"])),
            "largestGap": number(gaps[largest_field]),
            "largestField": largest_field,
        }
    )

focus_records = {record["name"]: record for record in records if record["name"] in FOCUS}
focus_ids = [focus_records[name]["id"] for name in FOCUS]
focus_pair = next(
    pair for pair in pairs if {pair["a"], pair["b"]} == set(focus_ids)
)
close_pairs = [pair for pair in pairs if pair["overallGap"] <= 0.005]
focus_rank = 1 + sorted(close_pairs, key=lambda pair: (-pair["largestGap"], pair["overallGap"])) .index(focus_pair)

history = {}
for country in FOCUS:
    rows = countries.loc[countries["country"] == country].sort_values("year")
    history[country] = [
        {
            "year": int(row["year"]),
            "total": number(row["dwrap_icw"]),
            **{key: number(row[column]) for key, _, column in FIELDS},
            "policy": None if pd.isna(row["policy"]) else str(row["policy"]),
        }
        for _, row in rows.iterrows()
    ]

map_years = {}
map_coverage = {}
for year, year_rows in countries.groupby("year"):
    mapped = []
    for _, row in year_rows.iterrows():
        key = map_key(row["country"])
        if not key:
            continue
        mapped.append(
            [
                key,
                row["country"],
                number(row["dwrap_icw"]),
                *[number(row[column]) for _, _, column in FIELDS],
            ]
        )
    map_years[str(int(year))] = mapped
    map_coverage[str(int(year))] = {
        "mapped": len(mapped),
        "total": int(len(year_rows)),
    }

payload = {
    "summary": {
        "rawRows": int(len(data)),
        "benchmarkRows": int((data["ccode"] >= 998).sum()),
        "countryYearRows": int(len(countries)),
        "historicalEntities": int(countries["country"].nunique()),
        "currentEntities": int(len(latest)),
        "firstYear": int(countries["year"].min()),
        "lastYear": int(countries["year"].max()),
        "possiblePairs": int(len(pairs)),
        "closePairs": int(len(close_pairs)),
        "pairTolerance": 0.005,
        "focusRankAmongClosePairs": int(focus_rank),
    },
    "fields": [{"key": key, "label": label} for key, label, _ in FIELDS],
    "countries": records,
    "pairs": pairs,
    "map": {
        "columns": ["mapKey", "country", "total", *[key for key, _, _ in FIELDS]],
        "years": map_years,
        "coverage": map_coverage,
    },
    "focus": {
        "names": list(FOCUS),
        "ids": focus_ids,
        "pair": focus_pair,
        "history": history,
    },
}

OUTPUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"Wrote {OUTPUT} ({OUTPUT.stat().st_size:,} bytes)")

