import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { expect, it } from "vitest";
import profile from "./hoodie-surfaces.json";

for (const side of ["front", "back"] as const)
  it(
    "registers " + side + " decoration coverage to individual native alpha boundaries",
    async () => {
      const dir = "public/images/design-studio/hoodies/";
      const name = "hoodie-black-" + side + ".png";
      const original = await readFile(dir + name);
      expect(createHash("sha256").update(original).digest("hex")).toBe(profile[side]);
      const alpha = await sharp(original).extractChannel("alpha").raw().toBuffer();
      const { data: mask, info } = await sharp(dir + "surfaces/" + name)
        .extractChannel("alpha")
        .raw()
        .toBuffer({ resolveWithObject: true });
      expect([info.width, info.height]).toEqual([1774, 887]);
      let nearEdge = 0,
        maxError = 0;
      for (let y = 240; y < 875; y++)
        for (let x = 2; x < 1772; x++) {
          const i = y * 1774 + x;
          if (
            alpha[i]! >= 128 !== alpha[i + 1]! >= 128 ||
            alpha[i]! >= 128 !== alpha[i + 1774]! >= 128
          ) {
            nearEdge++;
            maxError = Math.max(maxError, Math.abs(alpha[i]! - mask[i]!));
          }
        }
      expect(nearEdge).toBeGreaterThan(2100);
      expect(maxError).toBeLessThanOrEqual(2);
      for (const [x, y] of [
        [887, 310],
        [887, 530],
        [887, 766],
        [710, 145],
        [887, 20],
        [1058, 147],
      ])
        expect(mask[y! * 1774 + x!]).toBe(255);
      for (const [x, y] of [
        [255, 112],
        [1520, 133],
        [970, 882],
        [560, 712],
      ])
        expect(mask[y! * 1774 + x!]).toBe(0);
      for (const [x, y] of [
        [887, 92],
        [800, 91],
        [972, 90],
        [887, 166],
        [887, 196],
      ]) {
        expect(alpha[y! * 1774 + x!]).toBeGreaterThan(245);
        expect(mask[y! * 1774 + x!]).toBe(side === "front" ? 0 : 255);
      }
      if (side === "front") {
        // Hand-read inner-rim intercepts in the original, independent of SVG curve data.
        // Check both edges along four scanlines; leave the separately measured top lip intact.
        for (const [y, left, right] of [
          [81, 740, 1035],
          [111, 772, 1003],
          [145, 807, 967],
          [181, 852, 921],
        ]) {
          const failures = [];
          for (const [x, dx] of [
            [left!, -1],
            [right!, 1],
          ]) {
            const inside = mask[y! * 1774 + x! - 7 * dx!],
              outside = mask[y! * 1774 + x! + 7 * dx!];
            if (inside !== 0 || outside !== 255) failures.push({ x, y, inside, outside });
          }
          expect(failures).toEqual([]);
        }
      }
    },
  );
