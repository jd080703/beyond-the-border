from __future__ import annotations

import json
import math
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parent / "tmp" / "world-full.geojson"
OUTPUT = ROOT / "data" / "world-simplified.geojson"
MIN_DISTANCE = 0.075


def distance(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def simplify_ring(ring):
    if len(ring) <= 24:
        return [[round(x, 3), round(y, 3)] for x, y in ring]

    kept = [ring[0]]
    for point in ring[1:-1]:
        if distance(point, kept[-1]) >= MIN_DISTANCE:
            kept.append(point)
    kept.append(ring[-1])

    if len(kept) < 4:
        kept = ring
    return [[round(x, 3), round(y, 3)] for x, y in kept]


def simplify_geometry(geometry):
    if geometry["type"] == "Polygon":
        coordinates = [simplify_ring(ring) for ring in geometry["coordinates"]]
    elif geometry["type"] == "MultiPolygon":
        coordinates = [
            [simplify_ring(ring) for ring in polygon]
            for polygon in geometry["coordinates"]
        ]
    else:
        raise ValueError(f"Unsupported geometry: {geometry['type']}")
    return {"type": geometry["type"], "coordinates": coordinates}


source = json.loads(SOURCE.read_text(encoding="utf-8"))
features = []
for feature in source["features"]:
    properties = feature["properties"]
    features.append(
        {
            "type": "Feature",
            "properties": {
                "name": properties["name"],
                "iso3": properties["ISO3166-1-Alpha-3"],
            },
            "geometry": simplify_geometry(feature["geometry"]),
        }
    )

OUTPUT.write_text(
    json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":")),
    encoding="utf-8",
)
print(f"Wrote {OUTPUT} ({OUTPUT.stat().st_size:,} bytes)")

