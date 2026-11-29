"""Author the v3 rigid preview charts from the two original alpha silhouettes.

Run with the same numpy, OpenCV and Shapely >=2.1 authoring tools as v2.
Only the resulting numeric profile is used by the editor.
"""

import json
import math
import runpy
import subprocess
from pathlib import Path

from shapely import get_parts, union_all, voronoi_polygons
from shapely.affinity import affine_transform
from shapely.geometry import LineString, MultiPoint, box

ROOT = Path(__file__).resolve().parents[1]
shared = runpy.run_path(str(ROOT / "scripts/hoodie-edge-profile.py"))

# Clockwise front/back photographs have different sleeve angles and cuff heights.
# These measured points describe named contacts in the original 1774 x 887 space.
# Each left/right pair is listed in the SAME garment direction (e.g. neck to wrist).
CONTACTS = {
    "front": {
        "left-body": [
            (575, 485),
            (581, 515),
            (582, 650),
            (587, 768),
            (609, 865),
            (614, 879),
        ],
        "right-body": [
            (1199, 484),
            (1192, 516),
            (1191, 650),
            (1185, 764),
            (1165, 865),
            (1160, 879),
        ],
        "hem": [(614, 879), (887, 880), (1160, 879)],
        "crown": [
            (715, 37),
            (727, 26),
            (799, 10),
            (887, 6),
            (998, 13),
            (1046, 26),
            (1063, 46),
        ],
        "left-hood": [(715, 37), (671, 136), (670, 149), (679, 163)],
        "right-hood": [(1063, 46), (1100, 130), (1103, 149), (1095, 164)],
        "left-outer-sleeve": [
            (679, 163),
            (593, 204),
            (412, 320),
            (216, 440),
            (97, 518),
            (68, 554),
            (27, 585),
        ],
        "right-outer-sleeve": [
            (1095, 164),
            (1180, 205),
            (1360, 320),
            (1556, 440),
            (1679, 521),
            (1693, 542),
            (1746, 592),
        ],
        "left-inner-sleeve": [
            (575, 485),
            (357, 560),
            (167, 624),
            (129, 630),
            (75, 657),
        ],
        "right-inner-sleeve": [
            (1199, 484),
            (1417, 560),
            (1598, 622),
            (1651, 633),
            (1698, 657),
        ],
        "left-cuff": [(27, 585), (48, 626), (75, 657)],
        "right-cuff": [(1746, 592), (1723, 628), (1698, 657)],
    },
    "back": {
        "left-body": [
            (576, 496),
            (585, 513),
            (587, 650),
            (591, 779),
            (609, 868),
            (615, 873),
        ],
        "right-body": [
            (1193, 498),
            (1187, 520),
            (1187, 650),
            (1183, 758),
            (1164, 865),
            (1160, 873),
        ],
        "hem": [(615, 873), (887, 873), (1160, 873)],
        "crown": [(732, 31), (783, 18), (887, 11), (981, 17), (1040, 31)],
        "left-hood": [(732, 31), (688, 124), (685, 139), (690, 153)],
        "right-hood": [(1040, 31), (1085, 125), (1085, 139), (1083, 154)],
        "left-outer-sleeve": [
            (690, 153),
            (583, 213),
            (451, 320),
            (290, 440),
            (118, 559),
            (89, 583),
            (77, 607),
            (33, 648),
        ],
        "right-outer-sleeve": [
            (1083, 154),
            (1189, 213),
            (1321, 320),
            (1480, 440),
            (1669, 572),
            (1739, 654),
        ],
        "left-inner-sleeve": [
            (576, 496),
            (431, 560),
            (159, 682),
            (129, 686),
            (86, 713),
        ],
        "right-inner-sleeve": [
            (1193, 498),
            (1336, 560),
            (1603, 680),
            (1643, 688),
            (1686, 715),
        ],
        "left-cuff": [(33, 648), (69, 702), (86, 713)],
        "right-cuff": [(1739, 654), (1703, 704), (1686, 715)],
    },
}


def opposite(name):
    if name in ("hem", "crown"):
        return "crown" if name == "hem" else "hem"
    hand, contact = name.split("-", 1)
    return ("right-" if hand == "left" else "left-") + contact


def frame(name, coordinates):
    line = LineString(coordinates)
    if name in ("crown", "hem"):
        pivot = min(coordinates, key=lambda p: abs(p[0] - 887))
        return pivot, 0
    if name.endswith("-body"):
        pivot = next(p for p in coordinates if p[1] == 650)
        a, b = coordinates[1], coordinates[3]
    else:
        pivot = line.interpolate(0.5, normalized=True).coords[0]
        a = line.interpolate(0.18, normalized=True).coords[0]
        b = line.interpolate(0.82, normalized=True).coords[0]
    return pivot, math.atan2(b[1] - a[1], b[0] - a[0])


def ownership(contacts):
    # Voronoi of samples on the actual contact polylines. Each source location
    # belongs to ONE nearest named contact, independently of the moving object.
    sites, owners = [], []
    for name, coords in contacts.items():
        line = LineString(coords)
        n = math.ceil(line.length / 8)
        for i in range(n):
            sites.append(line.interpolate((i + 0.5) / n, normalized=True))
            owners.append(name)
    cells = voronoi_polygons(
        MultiPoint(sites), extend_to=box(-2000, -2000, 3800, 2900), ordered=True
    )
    by_name = {name: [] for name in contacts}
    for owner, cell in zip(owners, get_parts(cells), strict=True):
        by_name[owner].append(cell)
    return {name: union_all(pieces) for name, pieces in by_name.items()}


def contact_strip(contacts, name, depth):
    coords = contacts[name]
    if name == "crown":
        # The upright crown-to-hem fold includes the width of the sloping hood
        # at its widest, then intersects the actual target silhouette.
        points = contacts["left-hood"] + contacts["right-hood"]
        return box(
            min(x for x, _ in points) - 2,
            min(y for _, y in coords) - depth,
            max(x for x, _ in points) + 2,
            max(y for _, y in coords) + depth,
        )

    # The finite tangential ends matter as much as normal depth. A round
    # 360px endpoint on the torso previously reached past the armpit all the
    # way to the shoulder, where an unused sliver could transfer to mid-body.
    def extension(a, b):
        dx, dy = a[0] - b[0], a[1] - b[1]
        k = 10 / math.hypot(dx, dy)
        return a[0] + k * dx, a[1] + k * dy

    line = LineString(
        [extension(coords[0], coords[1]), *coords, extension(coords[-1], coords[-2])]
    )
    return line.buffer(depth, quad_segs=3, cap_style="flat")


def register(side, other, shapes):
    source, target = CONTACTS[side], CONTACTS[other]
    sectors, target_sectors = ownership(source), ownership(target)
    records = []
    for name, coords in source.items():
        dest = opposite(name)
        (sx, sy), angle = frame(name, coords)
        (tx, ty), dest_angle = frame(dest, target[dest])
        rotation = dest_angle - angle
        c, s = math.cos(rotation), math.sin(rotation)
        x, y = tx - c * sx + s * sy, ty - s * sx - c * sy
        inverse = [c, s, -s, c, -c * x - s * y, s * x - c * y]
        surface = affine_transform(shapes[other], inverse)
        # Bound the continuation to the corresponding physical contact. In
        # particular an outer sleeve cannot re-enter a distant torso/cuff.
        depth = 360 if name in ("crown", "hem") or name.endswith("-body") else 155
        support = contact_strip(source, name, depth)
        target_support = contact_strip(target, dest, depth)
        allowed = support.difference(shapes[side])
        allowed = allowed.intersection(surface).intersection(
            affine_transform(target_support, inverse)
        )
        # Stable, shared precision: retain subpixel folds in the original contour.
        nearest_source = allowed.intersection(sectors[name])
        nearest_pair = nearest_source.intersection(
            affine_transform(target_sectors[dest], inverse)
        )
        bands = (
            nearest_pair,
            nearest_source.difference(nearest_pair),
            allowed.difference(nearest_source),
        )
        encoded = [shared["encode"](shared["triangles"](band)) for band in bands]
        assert encoded[0], (side, name)
        family = {"hem": "bottom", "crown": "top"}.get(name, name.split("-")[0])
        if "inner-sleeve" in name:
            family = "right" if family == "left" else "left"
        records.append(
            [
                name,
                family,
                round(math.degrees(rotation), 9),
                round(x, 8),
                round(y, 8),
                coords,
                encoded,
            ]
        )
    return records


if __name__ == "__main__":
    shapes = {s: shared["read_side"](s)[1] for s in CONTACTS}
    data = {
        s: register(s, other, shapes)
        for s, other in [("front", "back"), ("back", "front")]
    }
    out = ROOT / "src/modules/design-studio/editor/black-hoodie-rigid-profile.json"
    out.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf8")
    subprocess.run(
        [
            "node",
            str(ROOT / "node_modules/prettier/bin/prettier.cjs"),
            "--write",
            str(out),
        ],
        check=True,
    )
