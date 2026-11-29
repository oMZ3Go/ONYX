"""Compile fixed source ownership from the original rigid contact registration.

The first two bands already partition nearest source contacts. Only their
uncovered exterior needs a new ownership table. Reuse the original transform
and the original nearest bands so older project revisions remain reproducible.
Uses the geometry authoring tools documented in hoodie-edge-profile.py.
"""

import json
import math
from itertools import groupby
import runpy
import subprocess
from pathlib import Path

from shapely import union_all
from shapely.affinity import affine_transform
from shapely.geometry import Polygon

ROOT = Path(__file__).resolve().parents[1]
EDITOR = ROOT / "src/modules/design-studio/editor"
shared = runpy.run_path(str(ROOT / "scripts/hoodie-edge-profile.py"))
registration = runpy.run_path(str(ROOT / "scripts/hoodie-rigid-registration.py"))


def source_triangles(encoded):
    if not encoded:
        return []
    coords, triangles = encoded.split("|")
    x, y = 0, 0
    points = []
    for pair in coords.split():
        dx, dy = [int(i, 36) for i in pair.split(",")]
        x += dx
        y += dy
        points.append((x / 10000, y / 10000))
    return [Polygon([points[int(i, 36)] for i in triangle.split(",")]) for triangle in triangles.split()]


def geometry(encoded):
    return union_all(source_triangles(encoded),grid_size=shared["GRID"])


def compile_side(side, rows):
    meshes = {r[0]: [geometry(encoded) for encoded in r[-1]] for r in rows}
    owned = union_all([part for group in meshes.values() for part in group[:2]])
    sectors = registration["ownership"](registration["CONTACTS"][side])
    additional = {}
    for name, bands in meshes.items():
        # Neighbor contacts can fill the transition within one native contact
        # sampling interval. A narrow strip at the far side of a torso must
        # never travel to a sleeve merely because its rigid receiver ends.
        neighboring = bands[2].intersection(sectors[name].buffer(8))
        remaining = neighboring.difference(owned, grid_size=shared["GRID"])
        additional[name] = shared["encode"](shared["triangles"](remaining))
        owned = owned.union(remaining, grid_size=shared["GRID"])
    return visibility(rows,additional)


def visibility(rows, additional):
    # Split only triangles crossed by the edge of a higher-priority receiver.
    # The remaining triangles reference the original v3 geometry. Each bit
    # identifies a contact whose projected moving frame can cover this patch.
    charts = []
    assignments = {}
    prior = {}
    for name, _, degrees, x, y, _, bands in rows:
        s, c = math.sin(math.radians(degrees)), math.cos(math.radians(degrees))
        forward = [c, -s, s, c, x, y]
        inverse = [c, s, -s, c, -c*x-s*y, s*x-c*y]
        charts.append((name, forward, inverse, [*bands[:2], additional[name]]))
        assignments[name] = {"masks": [], "split": {}}
    for priority in range(3):
        for chart_id, (name, forward, inverse, bands) in enumerate(charts):
            current = affine_transform(geometry(bands[priority]), forward)
            if priority:
                neighbors = {
                    ident: affine_transform(cover, inverse) for ident, cover in prior.items()
                    if ident != chart_id and cover.intersects(current)
                }
                for triangle in source_triangles(bands[priority]):
                    pieces = {0: triangle}
                    for ident, neighbor in neighbors.items():
                        if not triangle.intersects(neighbor):
                            continue
                        cut = {}
                        for mask, piece in pieces.items():
                            if not piece.intersects(neighbor):
                                cut[mask] = piece
                                continue
                            inside = shared["polygonal"](piece.intersection(neighbor, grid_size=shared["GRID"]))
                            outside = shared["polygonal"](piece.difference(neighbor, grid_size=shared["GRID"]))
                            if inside.area > 0.0002:
                                cut[mask | (1 << ident)] = inside
                            if outside.area > 0.0002:
                                cut[mask] = outside
                        pieces = cut
                    record = assignments[name]
                    if len(pieces) == 1:
                        record["masks"].append(next(iter(pieces)))
                    else:
                        record["masks"].append(-1)
                        for mask, piece in pieces.items():
                            record["split"].setdefault(mask, []).append(piece)
            prior[chart_id] = union_all([prior.get(chart_id, Polygon()), current], grid_size=shared["GRID"])
    encoded = {}
    for name, record in assignments.items():
        runs = " ".join(
            shared["base36"](mask) + "," + shared["base36"](sum(1 for _ in values))
            for mask, values in groupby(record["masks"])
        )
        split = []
        for mask, polygons in record["split"].items():
            coords = shared["encode"](shared["triangles"](union_all(polygons, grid_size=shared["GRID"])))
            if coords:
                split.append([mask, coords])
        encoded[name] = [additional[name], runs, split]
    return encoded


if __name__ == "__main__":
    charts = json.loads((EDITOR / "black-hoodie-rigid-profile.json").read_text())
    result = {side: compile_side(side, rows) for side, rows in charts.items()}
    output = EDITOR / "black-hoodie-continuation-atlas.json"
    output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf8")
    subprocess.run(
        ["node", str(ROOT / "node_modules/prettier/bin/prettier.cjs"), "--write", str(output)],
        check=True,
    )
