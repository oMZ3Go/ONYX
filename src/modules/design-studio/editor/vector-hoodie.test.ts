import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { expect, it } from "vitest";
import { originalCuts } from "./garment-parts";
import { garmentPartAnchor, garmentPartPath, vectorHoodieSrc } from "./vector-hoodie";
import profile from "./hoodie-surfaces.json";
import rigid from "./black-hoodie-rigid-profile.json";
import { garmentOutlinePath } from "./vector-hoodie";

const originalDigests = {
  front: "863cb824a130a2a2d79a1cc2118053f04fdfe91c98dc2c93f2cc19ef47ae3b1d",
  back: "c2481600eb59004773a06883195d26194a612648bdb897f4ac17f63093529346",
};
const rgba = (paths: string) =>
  sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1774" height="887"><rect width="100%" height="100%"/>' +
        paths +
        "</svg>",
    ),
  )
    .removeAlpha()
    .extractChannel("red")
    .raw()
    .toBuffer();

for (const side of ["front", "back"] as const) {
  it(side + " preserves the V4 surveyed contacts on all twelve exterior seams", async () => {
    const vector = await rgba('<path fill="white" d="' + garmentOutlinePath(side) + '"/>');
    const legacy = await sharp("public/images/design-studio/hoodies/hoodie-black-" + side + ".png")
      .extractChannel("alpha")
      .raw()
      .toBuffer();
    const distances: number[] = [];
    let largestChange = 0;
    const distance = (mask: Buffer, x: number, y: number) => {
      let nearest = Infinity;
      for (let j = Math.max(0, Math.floor(y) - 6); j < Math.min(886, y + 7); j++)
        for (let i = Math.max(0, Math.floor(x) - 6); i < Math.min(1773, x + 7); i++) {
          const k = j * 1774 + i,
            solid = mask[k]! >= 128;
          if (solid !== mask[k + 1]! >= 128)
            nearest = Math.min(nearest, Math.hypot(x - i - 1, y - j - 0.5));
          if (solid !== mask[k + 1774]! >= 128)
            nearest = Math.min(nearest, Math.hypot(x - i - 0.5, y - j - 1));
        }
      return nearest;
    };
    expect(rigid[side]).toHaveLength(12);
    for (const entry of rigid[side]) {
      const points = entry[5] as [number, number][];
      for (let i = 1; i < points.length; i++) {
        const [ax, ay] = points[i - 1]!,
          [bx, by] = points[i]!;
        const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 4);
        for (let j = 0; j <= n; j++) {
          const x = ax + ((bx - ax) * j) / n,
            y = ay + ((by - ay) * j) / n;
          const next = distance(vector, x, y);
          distances.push(next);
          largestChange = Math.max(largestChange, Math.abs(next - distance(legacy, x, y)));
        }
      }
    }
    expect(distances.length).toBeGreaterThan(1200);
    expect(Math.max(...distances)).toBeLessThan(5);
    expect(distances.sort((a, b) => a - b)[Math.floor(0.95 * distances.length)]).toBeLessThan(2.1);
    expect(largestChange).toBeLessThanOrEqual(1);
  });
  it(
    side + " uses the original cut curves, anatomical IDs and visible paint order on every part",
    async () => {
      const bytes = await readFile("public" + vectorHoodieSrc(side, "black"));
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(originalDigests[side]);
      const source = bytes.toString("utf8");
      const scale = source.match(/<g[^>]*\btransform="(scale\([\d.]+\))"[^>]*>/)![1];
      const raw = [...source.matchAll(/<g[^>]*data-part="([^"]+)"[^>]*>\s*<path\b([^>]*)\/>/g)];
      expect(raw.map((m) => m[1]).sort()).toEqual([...originalCuts(side)].sort());
      const path = (d: string, value: number) =>
        '<path d="' + d + '" fill="rgb(' + value + ',0,0)"/>';
      // Independent painter: raw cuts in the author's fabric space and XML order;
      // higher parts overwrite their predecessors. Never uses the derived clip for the oracle.
      const original =
        '<g transform="' +
        scale +
        '">' +
        raw
          .map((m, i) => {
            expect(m[2]).toContain('id="' + m[1] + '-cut"');
            return path(m[2]!.match(/\bd="([^"]+)"/)![1]!, (i + 1) * 20);
          })
          .join("") +
        "</g>" +
        (side === "front" ? path(profile.frontOpening, 0) : "");
      const expected = await rgba(original);
      const full = await rgba(path(garmentPartPath(side), 255));
      const body = await rgba(path(garmentPartPath(side, "torso-full"), 255));
      const hood = await rgba(path(garmentPartPath(side, "hood"), 255));
      for (const [i, part] of raw
        .map((m) => originalCuts(side).find((p) => p === m[1])!)
        .entries()) {
        const actual = await rgba(path(garmentPartPath(side, part), 255));
        const ink = (i + 1) * 20;
        let interior = 0,
          exterior = 0,
          wrong = 0;
        for (let y = 1; y < 886; y += 2)
          for (let x = 1; x < 1773; x += 2) {
            const k = y * 1774 + x,
              sample = expected[k]!;
            // A 3x3 constant neighborhood excludes only coverage samples touching a cut.
            if (
              sample % 20 ||
              [k - 1775, k - 1774, k - 1773, k - 1, k + 1, k + 1773, k + 1774, k + 1775].some(
                (j) => expected[j] !== sample,
              )
            )
              continue;
            if (sample === ink) {
              interior++;
              if (actual[k] !== 255 || full[k] !== 255) wrong++;
              // Logical masks must preserve every independently identified
              // visible source cut and never take a neighboring part's ink.
              const isBody =
                side === "back"
                  ? !part.startsWith("hood")
                  : part === "torso" || part === "hood-lining";
              const isHood = part === "hood-crown" || part.startsWith("hood-wearer-");
              if (body[k] !== (isBody ? 255 : 0) || hood[k] !== (isHood ? 255 : 0)) wrong++;
            } else {
              exterior++;
              if (actual[k] !== 0 || (!sample && (full[k] !== 0 || hood[k] !== 0 || body[k] !== 0)))
                wrong++;
            }
          }
        expect({ part, wrong }).toEqual({ part, wrong: 0 });
        // The visible lining is a thin strip around the 178px-deep aperture.
        // Its material covers ~1390 native pixels but only four sampled interiors
        // are a full 3x3 neighborhood clear of either antialiased boundary.
        expect(interior).toBeGreaterThan(part === "hood-lining" ? 0 : 20);
        expect(actual.reduce((sum, value) => sum + value, 0) / 255).toBeGreaterThan(1200);
        expect(exterior).toBeGreaterThan(250000);
        const anchor = garmentPartAnchor(side, part);
        expect(expected[anchor.y * 1774 + anchor.x]).toBe(ink);
      }
      const sleeve = garmentPartAnchor(side, "sleeve-wearer-right");
      for (const [part, mask] of [
        ["torso-full", body],
        ["hood", hood],
      ] as const) {
        const { x, y } = garmentPartAnchor(side, part);
        expect(mask[y * 1774 + x]).toBe(255);
      }
      expect(side === "front" ? sleeve.x < 887 : sleeve.x > 887).toBe(true);
      expect(full[100 * 1774 + 887]).toBe(side === "front" ? 0 : 255);
      for (const [color, fill] of [
        ["white", "#e5e4de"],
        ["blue", "#426c91"],
      ] as const) {
        expect(await readFile("public" + vectorHoodieSrc(side, color), "utf8")).toBe(
          source.replace('fill="#222224"', 'fill="' + fill + '"'),
        );
      }
    },
  );
}
