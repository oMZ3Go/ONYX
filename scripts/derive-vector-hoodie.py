"""Rebuild registered geometry from ONYX originals (fontTools and skia-pathops 0.9.2).

Run only when replacing the approved artwork; the application needs neither tool.
"""

import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

import pathops
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.svgLib.path import parse_path

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "public/images/design-studio/hoodies/vector"
EDITOR = ROOT / "src/modules/design-studio/editor"


def path_from_svg(commands):
    path = pathops.Path()
    parse_path(commands, path.getPen())
    return path


def commands(path):
    pen = SVGPathPen(None, ntos=lambda n: f"{n:.3f}".rstrip("0").rstrip("."))
    path.draw(pen)
    return pen.getCommands()


def interior_anchor(path):
    # Largest filled square on a two-document-pixel grid. Its center stays
    # inside thin, concave fabric where the bounding-box center falls in air.
    x0, y0, x1, y1 = map(int, path.bounds)
    xs = range(x0, x1 + 1, 2)
    prev = [0] * (len(xs) + 1)
    largest, anchor = 0, None
    for y in range(y0, y1 + 1, 2):
        row = [0]
        for i, x in enumerate(xs, 1):
            size = 1 + min(prev[i], prev[i-1], row[-1]) if path.contains((x, y)) else 0
            row.append(size)
            if size > largest:
                largest, anchor = size, {"x": x-size+1, "y": y-size+1}
        prev = row
    assert anchor and path.contains((anchor["x"], anchor["y"]))
    return anchor


def derive(side):
    source = ASSETS / f"ONYX-Hoodie-{side.title()}.svg"
    original = source.read_bytes()
    doc = ET.fromstring(original)
    fabric = doc.find("*[@id='fabric']")
    scale = float(re.fullmatch(r"scale\(([^)]+)\)", fabric.attrib["transform"])[1])
    cuts = {}
    for group in fabric:
        part = group.get("data-part")
        if part:
            cut = group.find(f"*[@id='{part}-cut']")
            cuts[part] = path_from_svg(cut.attrib["d"]).transform(scale, 0, 0, scale)

    covered = pathops.Path()
    aperture = pathops.Path()
    if side == "front":
        aperture = path_from_svg(json.loads((EDITOR / "hoodie-surfaces.json").read_text())["frontOpening"])
    parts, anchors, extents, patches = {}, {}, {}, {}
    for part, cut in reversed(cuts.items()):
        visible = pathops.op(cut, covered, pathops.PathOp.DIFFERENCE)
        decorated = pathops.op(visible, aperture, pathops.PathOp.DIFFERENCE)
        patches[part] = decorated
        parts[part] = commands(decorated)
        anchors[part] = interior_anchor(decorated)
        extents[part] = {"top": round(decorated.bounds[1], 3), "bottom": round(decorated.bounds[3], 3)}
        print(side, part, round(decorated.area, 1))
        covered = pathops.op(covered, cut, pathops.PathOp.UNION)

    for color, fill in {"white": b"#e5e4de", "blue": b"#426c91"}.items():
        (ASSETS / f"{source.stem}-{color}.svg").write_bytes(
            original.replace(b'fill="#222224"', b'fill="' + fill + b'"', 1)
        )
    # Keep the original .ox registration immutable. Compute customer regions
    # only after the pocket, hood overlap and aperture have been removed.
    regions = {}
    for name, members in {
        "torso-full": ["torso", "hood-lining"],
        "hood": ["hood-wearer-right", "hood-wearer-left", "hood-crown"],
    }.items():
        region = patches[members[0]]
        for member in members[1:]:
            if member in patches:
                region = pathops.op(region, patches[member], pathops.PathOp.UNION)
        regions[name] = {
            "path": commands(region),
            "anchor": interior_anchor(region),
            "bounds": {"top": round(region.bounds[1], 3), "bottom": round(region.bounds[3], 3)},
        }
    return {
        "outline": commands(covered),
        "surface": commands(pathops.op(covered, aperture, pathops.PathOp.DIFFERENCE)),
        "parts": parts,
        "anchors": anchors,
        "verticalBounds": extents,
    }, regions


if __name__ == "__main__":
    result, regions = {}, {}
    for side in ["front", "back"]:
        result[side], regions[side] = derive(side)
    (EDITOR / "vector-hoodie-geometry.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    (EDITOR / "hoodie-regions.json").write_text(json.dumps(regions, indent=2) + "\n", encoding="utf-8")
