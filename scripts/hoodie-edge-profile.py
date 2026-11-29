"""Regenerate the static preview mesh from the two registered originals.

Authoring dependencies: Python, numpy, opencv-python and Shapely >=2.1.
The Studio ships the resulting geometry and never runs the image analysis.
"""

from pathlib import Path
from collections import defaultdict
import hashlib
import json
import math
import subprocess
import cv2
import numpy as np
from shapely import constrained_delaunay_triangles, get_parts, union_all, set_precision
from shapely.affinity import affine_transform
from shapely.geometry import Polygon, box

ROOT = Path(__file__).resolve().parents[1]
GRID = 0.0001
SPECS = {
    "front": "8941eb1c20963453aeb4df94eade6be4a0da372231e4e2b06455e2b555fe5f3b",
    "back": "348204391d2cd0183e7c6a2d412a837b653b2c73e70b5974c05e1dd54d687e5b",
}


def read_side(side):
    path = ROOT / f"public/images/design-studio/hoodies/hoodie-black-{side}.png"
    assert hashlib.sha256(path.read_bytes()).hexdigest() == SPECS[side]
    mask = (cv2.imread(str(path), cv2.IMREAD_UNCHANGED)[:, :, 3] >= 128).astype("uint8")
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    contour = max(contours, key=cv2.contourArea)
    simplified = cv2.approxPolyDP(contour, 1.25, True).reshape(-1, 2)
    # OpenCV locates pixel centers; half a pixel restores the document's edge convention.
    polygon = Polygon(simplified + 0.5).buffer(0.5, join_style="mitre").simplify(0.45)
    return mask, polygon


def runs(row):
    borders = np.flatnonzero(np.diff(np.r_[0, row.astype(int), 0])).reshape(-1, 2)
    return [(int(a), int(b)) for a, b in borders if b - a >= 6]


def matched_rows(source, target, horizontal):
    srows, trows = (source, target) if horizontal else (source.T, target.T)
    tracks = defaultdict(list)
    for v, (a, b) in enumerate(zip(srows, trows)):
        sr, tr = runs(a), runs(b)
        # Pair matching torso/sleeve components across the same scanline. A far-away
        # cuff run cannot borrow the main torso when component topology changes.
        candidates = []
        for i, (lo, hi) in enumerate(sr):
            left, right = (len(a) - hi, len(a) - lo) if horizontal else (lo, hi)
            for j, (l, r) in enumerate(tr):
                if min(right, r) + 18 > max(left, l):
                    candidates.append((abs((left + right) - (l + r)), i, j))
        assigned_s, assigned_t = set(), set()
        for _, i, j in sorted(candidates):
            if i in assigned_s or j in assigned_t:
                continue
            assigned_s.add(i)
            assigned_t.add(j)
            lo, hi = sr[i]
            l, r = tr[j]
            for direction, start, end, gap in [
                (-1, lo, r, lo - sr[i - 1][1] if i else r - l),
                (+1, hi, l, sr[i + 1][0] - hi if i + 1 < len(sr) else r - l),
            ]:
                key = (len(sr), len(tr), i, j, direction)
                track = tracks[key]
                if not track or track[-1][-1][0] != v - 1:
                    track.append([])
                track[-1].append((v, start, end, min(r - l, gap)))
    return tracks


def segments(points):
    """Piecewise-linear fit of both boundary edges and the finite transparent gap."""
    if len(points) < 2:
        return
    first, last = points[0], points[-1]
    values = np.asarray(points, dtype=float)
    factors = ((values[:, 0] - first[0]) / (last[0] - first[0]))[:, None]
    errors = np.abs(
        values[:, 1:] - (values[0, 1:] + factors * (values[-1, 1:] - values[0, 1:]))
    )
    # Fit edge locations to 1.5 px, depth to 7 px (the gross mask is intersected below).
    scores = (errors / [1.5, 1.5, 7]).max(axis=1)
    split = int(np.argmax(scores))
    if scores[split] > 1 and 0 < split < len(points) - 1:
        yield from segments(points[: split + 1])
        yield from segments(points[split:])
        return
    yield first, last


def charts(source, target):
    result = []
    for horizontal in [True, False]:
        for key, chains in matched_rows(source, target, horizontal).items():
            sign = key[-1]
            name = (
                ("left" if sign < 0 else "right")
                if horizontal
                else ("top" if sign < 0 else "bottom")
            )
            for chain in chains:
                # Cell edges meet across consecutive rows and at topology changes.
                chain = (
                    [(chain[0][0], *chain[0][1:])]
                    + [(p[0] + 0.5, *p[1:]) for p in chain]
                    + [(chain[-1][0] + 1, *chain[-1][1:])]
                )
                for first, last in segments(chain):
                    v0, s0, d0, z0 = first
                    v1, s1, d1, z1 = last
                    slope = ((d1 - s1) - (d0 - s0)) / (v1 - v0)
                    offset = d0 - s0 - slope * v0
                    result.append(
                        (name, horizontal, sign, v0, v1, s0, s1, z0, z1, slope, offset)
                    )
    return result


def triangles(shape):
    for p in get_parts(shape):
        if p.geom_type == "GeometryCollection" or p.geom_type == "MultiPolygon":
            yield from triangles(p)
            continue
        if p.geom_type != "Polygon" or p.area < 0.15:
            continue
        for tri in get_parts(constrained_delaunay_triangles(p)):
            if tri.area >= 0.15:
                yield list(tri.exterior.coords)[:3]


def base36(n):
    if n < 0:
        return "-" + base36(-n)
    alphabet = "0123456789abcdefghijklmnopqrstuvwxyz"
    result = ""
    while n:
        n, i = divmod(n, 36)
        result = alphabet[i] + result
    return result or "0"


def encode(tris):
    # Index shared vertices within each affine chart. Delta-coded fixed-point
    # coordinates preserve subpixel partitions without repeating vertex strings.
    vertices = {}
    triangles = []
    for tri in tris:
        ids = []
        for x, y in tri:
            point = (round(x / GRID), round(y / GRID))
            if point not in vertices:
                vertices[point] = len(vertices)
            ids.append(base36(vertices[point]))
        triangles.append(",".join(ids))
    coords = []
    a = b = 0
    for x, y in vertices:
        coords.append(base36(x - a) + "," + base36(y - b))
        a, b = x, y
    return " ".join(coords) + "|" + " ".join(triangles) if triangles else ""


def polygonal(shape):
    if shape.geom_type in ("Polygon", "MultiPolygon"):
        return shape
    pieces = [p for p in get_parts(shape) if p.geom_type in ("Polygon", "MultiPolygon")]
    return union_all(pieces, grid_size=GRID) if pieces else Polygon()


class Occupied:
    """Local spatial index for disjoint accepted polygons during profile generation."""

    def __init__(self):
        self.tiles = defaultdict(list)
        self.shapes = []

    def tile_keys(self, shape):
        xmin, ymin, xmax, ymax = shape.bounds
        return (
            (x, y)
            for x in range(math.floor(xmin / 64), math.floor(xmax / 64) + 1)
            for y in range(math.floor(ymin / 64), math.floor(ymax / 64) + 1)
        )

    def available(self, shape):
        shape = polygonal(shape)
        if shape.is_empty:
            return shape
        neighbors = {
            i for key in self.tile_keys(shape) for i in self.tiles.get(key, ())
        }
        for i in sorted(neighbors):
            occupied = self.shapes[i]
            if shape.intersects(occupied):
                shape = polygonal(shape.difference(occupied, grid_size=GRID))
            if shape.is_empty:
                break
        return shape

    def add(self, shape):
        shape = polygonal(shape)
        if shape.is_empty:
            return
        i = len(self.shapes)
        self.shapes.append(shape)
        for key in self.tile_keys(shape):
            self.tiles[key].append(i)


def register(source, target, source_shape, target_shape):
    plan = charts(source, target)
    patches = defaultdict(list)
    used_s, used_t = Occupied(), Occupied()
    # The established flanks have their own continuous horizontal correspondence.
    # Fit tolerances must not send a subpixel between two measured slopes to a cuff.
    flank_source = union_all([box(450, 560, 594, 760), box(1175, 560, 1324, 760)])
    # Nearest-depth bands take precedence, then row charts before column charts
    # for exact ties. Reserve both coordinate systems before accepting another cell.
    stops = [0, 8, 24, 52, 96, 160, 256, 400, 640, 1024, 2000]
    bands = [(0, 128, True)] + [
        (near, far, False) for near, far in zip(stops, stops[1:])
    ]
    for near, far, torso in bands:
        for idx, (name, h, sign, v0, v1, s0, s1, z0, z1, m, b) in enumerate(plan):
            if max(z0, z1) <= near:
                continue

            def xy(v, s, depth):
                return (s + sign * depth, v) if h else (v, s + sign * depth)

            quad = Polygon(
                [
                    xy(v0, s0, min(near, z0)),
                    xy(v1, s1, min(near, z1)),
                    xy(v1, s1, min(far, z1)),
                    xy(v0, s0, min(far, z0)),
                ]
            )
            if not h:
                quad = quad.difference(flank_source)
            if torso:
                # Preserve the established lower-flank correspondence before assigning
                # decorative sleeve/hem routes competing for the same destination pixels.
                if (
                    not h
                    or v1 <= 560
                    or v0 >= 760
                    or not (510 < s0 < 650 or 1110 < s0 < 1250)
                ):
                    continue
                quad = quad.intersection(
                    Polygon([(0, 560), (1774, 560), (1774, 760), (0, 760)])
                )
            matrix = (1, m, 0, 1, b, 0) if h else (1, 0, m, 1, 0, b)
            reverse = (1, -m, 0, 1, -b, 0) if h else (1, 0, -m, 1, 0, -b)
            source_area = used_s.available(
                quad.difference(source_shape, grid_size=GRID)
            )
            if source_area.is_empty:
                continue
            valid = used_t.available(
                affine_transform(source_area, matrix).intersection(
                    target_shape, grid_size=GRID
                )
            )
            if valid.area < 0.25:
                continue
            allowed = set_precision(affine_transform(valid, reverse), GRID)
            if allowed.is_empty or allowed.area < 0.25:
                continue
            patches[idx].append(allowed)
            used_s.add(allowed)
            used_t.add(set_precision(affine_transform(allowed, matrix), GRID))
    result = []
    for idx, pieces in patches.items():
        name, h, sign, v0, v1, s0, s1, z0, z1, m, b = plan[idx]
        region = union_all(pieces, grid_size=GRID).simplify(
            GRID / 2, preserve_topology=True
        )
        encoded = encode(triangles(region))
        if encoded:
            result.append([name, round(m, 8), round(b, 5), encoded])
    return result


if __name__ == "__main__":
    inputs = {s: read_side(s) for s in SPECS}
    profile = {}
    for side, other in [("front", "back"), ("back", "front")]:
        mask, shape = inputs[side]
        points = list(shape.exterior.coords)[:-1]
        outline = "M" + "L".join(f"{x:.1f},{y:.1f}" for x, y in points) + "Z"
        patches = register(mask, inputs[other][0], shape, inputs[other][1])
        profile[side] = {
            "outline": outline,
            "surface": encode(triangles(shape)),
            "charts": patches,
        }
        print(side, len(points), "contour vertices", len(patches), "charts", flush=True)
    out = ROOT / "src/modules/design-studio/editor/black-hoodie-edge-profile.json"
    out.write_text(json.dumps(profile, separators=(",", ":")) + "\n", encoding="utf8")
    subprocess.run(
        [
            "node",
            str(ROOT / "node_modules/prettier/bin/prettier.cjs"),
            "--write",
            str(out),
        ],
        check=True,
    )
