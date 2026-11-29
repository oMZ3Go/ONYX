"""Compare before/after browser paint to an independent native sleeve ruler.

Input is two runs of capture-hoodie-wrap-reference.mjs. Uses OpenCV, numpy and
Pillow only for offline measurement and portable review plates.
"""

import argparse
import json
import math
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]


def load(path):
    pixels = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
    if pixels is None:
        raise FileNotFoundError(path)
    return pixels


def garment(side):
    return load(ROOT / f"public/images/design-studio/hoodies/hoodie-black-{side}.png")


def ruler(mask, right, lo, hi):
    points = []
    for y in [*range(lo, hi, 8), hi]:
        run = np.flatnonzero(mask[y] >= 128)
        points.append((run[-1] + 1 if right else run[0], y))
    points = np.array(points)
    lengths = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
    a, center, b = [
        np.array([np.interp(f * lengths[-1], lengths, points[:, i]) for i in (0, 1)])
        for f in (0.18, 0.50, 0.82)
    ]
    return center, math.atan2(*(b - a)[::-1])


def premult(pixels):
    return np.dstack(
        (pixels[:, :, :3].astype("float32") * pixels[:, :, 3:4] / 255, pixels[:, :, 3])
    )


def actual(folder, source, placement, face):
    return load(folder / f"{source}-{placement}-{face}.png")


def islands(pixels):
    _, _, data, _ = cv2.connectedComponentsWithStats(
        (pixels[:, :, 3] > 100).astype("uint8"), 8
    )
    return sum(int(s[4] > 60) for s in data[1:])


def compare(side, before, after):
    dest = "back" if side == "front" else "front"
    a, b = garment(side)[:, :, 3], garment(dest)[:, :, 3]
    p, r = ruler(a, False, *((163, 585) if side == "front" else (153, 648)))
    q, t = ruler(b, True, *((154, 654) if dest == "back" else (164, 592)))
    c, s = math.cos(t - r), math.sin(t - r)
    yy, xx = np.indices(a.shape)
    u = p[0] + (xx - q[0]) * c + (yy - q[1]) * s
    v = p[1] - (xx - q[0]) * s + (yy - q[1]) * c
    mx, my = u.astype("float32"), v.astype("float32")
    rx, ry = ((mx - 440) * 364 / 320 + 181.5), ((my - 335) * 364 / 320 + 183.5)
    fixture = load(before / "diagnostic.png")
    expected = cv2.remap(fixture, rx, ry, cv2.INTER_LINEAR)
    exterior = (b > 245) & (cv2.remap(a, mx, my, cv2.INTER_NEAREST) < 8)
    native = premult(expected)
    kernel = np.ones((11, 11), "uint8")
    uniform = (
        np.max(cv2.dilate(native, kernel) - cv2.erode(native, kernel), axis=2) < 12
    )
    valid = (
        exterior
        & uniform
        & (native[:, :, 3] > 50)
        & (u > 297)
        & (u < 560)
        & (v > 210)
        & (v < 420)
        & (rx > 4)
        & (rx < 359)
        & (ry > 4)
        & (ry < 363)
    )
    stats = {
        "probes": int(valid.sum()),
        "rotationDegrees": round(math.degrees(t - r), 3),
    }
    for label, folder in [("incoming", before), ("rigid", after)]:
        sample = actual(folder, side, "outer-sleeve", dest)
        error = np.max(np.abs(premult(sample) - native), axis=2)[valid]
        stats[label] = {
            "errorsAbove15": int((error > 15).sum()),
            "meanChannelError": round(float(error.mean()), 3),
            "outerSleeveIslands": islands(sample),
            "middleChestPixels": int((sample[150:550, 780:1090, 3] > 90).sum()),
            "cuffIslands": islands(actual(folder, side, "cuff", dest)),
        }
    expected[~exterior] = 0
    return expected, stats


def photo(face, art):
    bg = Image.new("RGBA", (1774, 887), "#e5e6e4")
    for paint in [garment(face), art]:
        bg.alpha_composite(Image.fromarray(cv2.cvtColor(paint, cv2.COLOR_BGRA2RGBA)))
    return bg.convert("RGB")


def font(size, bold=False):
    for name in (
        ("arialbd.ttf", "DejaVuSans-Bold.ttf")
        if bold
        else ("arial.ttf", "DejaVuSans.ttf")
    ):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default(size=size)


def label(canvas, xy, text, size=20, bold=False):
    ImageDraw.Draw(canvas).text(xy, text, font=font(size, bold), fill="#222d35")


def paste(canvas, frame, xy, size, rect=None):
    frame = frame.crop(rect) if rect else frame
    canvas.paste(frame.resize(size, Image.Resampling.LANCZOS), xy)


def vector_plate(samples, output):
    if not all(
        (samples / f"{kind}-actual.png").exists() for kind in ("ring", "sticker")
    ):
        return
    plate = Image.new("RGB", (1188, 607), "#f8f8f5")
    label(plate, (24, 16), "Native vector paint across the hem", 30, True)
    for i, title in enumerate(
        ["Unwrapped source", "Expected continuation", "Rendered continuation"]
    ):
        label(plate, (24 + i * 390, 68), title, 18, True)
    for row, (kind, source, dest, y, dy) in enumerate(
        [("ring", "front", "back", 859, -869), ("sticker", "back", "front", 918, -867)]
    ):
        original = load(samples / f"{kind}-original.png")
        observed = load(samples / f"{kind}-actual.png")
        expected = cv2.warpAffine(
            original, np.float32([[1, 0, 0], [0, 1, y - 445 + dy]]), (1774, 887)
        )
        dest_alpha = garment(dest)[:, :, 3]
        source_alpha = cv2.warpAffine(
            garment(source)[:, :, 3], np.float32([[1, 0, 0], [0, 1, dy]]), (1774, 887)
        )
        expected[(source_alpha > 127) | (dest_alpha < 128)] = 0
        top = 102 + row * 251
        label(
            plate,
            (24, top),
            ("Editable ring" if kind == "ring" else "Two-color sticker")
            + f" · {source.title()} to {dest.title()}",
            16,
        )
        for i, (frame, rect) in enumerate(
            [
                (photo(source, original), (680, 327, 1094, 555)),
                (photo(dest, expected), (680, 0, 1094, 228)),
                (photo(dest, observed), (680, 0, 1094, 228)),
            ]
        ):
            paste(plate, frame, (24 + i * 390, top + 27), (365, 201), rect)
    plate.save(output / "vector-continuation.webp", quality=90, method=6)


def build(before, after, output):
    output.mkdir(parents=True, exist_ok=True)
    stats = {}
    compare_sheet = Image.new("RGB", (1516, 854), "#f8f8f5")
    label(compare_sheet, (24, 18), "Outer sleeve registration", 32, True)
    for i, title in enumerate(
        [
            "Source artwork",
            "Independent reference",
            "Earlier projection",
            "Rigid projection",
        ]
    ):
        label(compare_sheet, (24 + i * 374, 70), title, 19, True)
    full = Image.new("RGB", (1544, 671), "#f8f8f5")
    label(full, (24, 14), "Where the front sleeve and cuff continue", 32, True)
    for i, title in enumerate(
        ["Source face", "Earlier back face", "Current back face"]
    ):
        label(full, (24 + i * 511, 66), title, 20, True)
    corners = Image.new("RGB", (1508, 955), "#f8f8f5")
    label(corners, (24, 16), "Corner ownership across both faces", 32, True)
    placements = ["upper-left", "upper-right", "lower-left", "lower-right"]
    for i, name in enumerate(placements):
        label(corners, (24 + i * 373, 68), name.replace("-", " ").title(), 20, True)
    for row, (side, dest) in enumerate([("front", "back"), ("back", "front")]):
        expected, stats[side] = compare(side, before, after)
        top = 106 + row * 372
        label(compare_sheet, (24, top), f"{side.title()} to {dest.title()}", 18, True)
        source = photo(side, actual(after, side, "outer-sleeve", side))
        original = photo(dest, actual(before, side, "outer-sleeve", dest))
        result = photo(dest, actual(after, side, "outer-sleeve", dest))
        for i, (frame, rect) in enumerate(
            [
                (source, (254, 155, 626, 475)),
                (photo(dest, expected), (1130, 195, 1502, 515)),
                (original, (1130, 195, 1502, 515)),
                (result, (1130, 195, 1502, 515)),
            ]
        ):
            paste(compare_sheet, frame, (24 + i * 374, top + 30), (358, 308), rect)
        for i, location in enumerate(placements):
            for j, face in enumerate((side, dest)):
                top = 105 + row * 415 + j * 192
                if i == 0:
                    label(
                        corners,
                        (24, top - 8),
                        f"{side.title()} source"
                        if j == 0
                        else f"{dest.title()} continuation",
                        15,
                    )
                paste(
                    corners,
                    photo(face, actual(after, side, location, face)),
                    (24 + i * 373, top + 17),
                    (350, 175),
                    (0, 0, 1774, 887),
                )
    for row, location in enumerate(["outer-sleeve", "cuff"]):
        y = 108 + row * 277
        label(full, (24, y), location.replace("-", " ").title(), 16)
        for i, (folder, face) in enumerate(
            [(after, "front"), (before, "back"), (after, "back")]
        ):
            paste(
                full,
                photo(face, actual(folder, "front", location, face)),
                (24 + i * 511, y + 25),
                (493, 246),
            )
    compare_sheet.save(output / "sleeve-reference.webp", quality=91, method=6)
    full.save(output / "sleeve-placement.webp", quality=90, method=6)
    corners.save(output / "corner-registration.webp", quality=89, method=6)
    vector_plate(after.parent / "reference", output)
    (output / "independent-readings.json").write_text(
        json.dumps(stats, indent=2) + "\n", encoding="utf8"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ["before", "after", "output"]:
        parser.add_argument(arg, type=Path)
    args = parser.parse_args()
    build(args.before, args.after, args.output)
