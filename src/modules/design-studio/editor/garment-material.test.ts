import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { expect, it } from "vitest";
import { fixtureStudioCatalog } from "../catalog/fixtures";
import { requiredResources } from "../projects/project-resources";
import cotton from "../projects/cotton-resources.json";
import fleece from "../projects/fleece-resources.json";
const inventory = { ...cotton, ...fleece };
import { createEditorProject } from "./migration";
import { parseEditorProject } from "./validation";
import { garmentMaterialSrc } from "./garment-material";
import { garmentOutlinePath } from "./vector-hoodie";

const project = createEditorProject(fixtureStudioCatalog, "onyx-hoodie", "hoodie-black", {
  id: "material-check",
  now: "2026-12-01T12:00:00.000Z",
});

it("keeps historical vector packages on the original six approved SVG resources", () => {
  const { material, ...garment } = project.garment;
  expect(material).toBe("fleece-v2");
  const historical = parseEditorProject({ ...project, garment });
  const content = { project: historical, originals: new Map(), resources: new Map() };
  expect(garmentMaterialSrc("front", historical.garment)).toMatch(/ONYX-Hoodie-Front\.svg$/);
  expect(requiredResources(content)).toHaveLength(6);
  expect(requiredResources({ ...content, project })).toHaveLength(12);
  expect(() =>
    parseEditorProject({ ...project, garment: { ...garment, material: "unknown" } }),
  ).toThrow("garment.material");
});

for (const material of ["cotton-v1", "fleece-v2"] as const)
  for (const side of ["front", "back"] as const) {
    for (const color of ["black", "white", "blue"] as const)
      it(
        side +
          " " +
          material +
          " " +
          color +
          " cotton keeps registered alpha, true-black calibration, white headroom and the original pocket or hood seam",
        async () => {
          const alpha = await sharp(
            Buffer.from(
              '<svg xmlns="http://www.w3.org/2000/svg" width="1774" height="887"><path d="' +
                garmentOutlinePath(side) +
                '"/></svg>',
            ),
          )
            .extractChannel("alpha")
            .raw()
            .toBuffer();
          // Decode each vector once and measure straight RGBA without repeated PNG encodes.
          const chest = (pixels: Buffer) => {
            return [0, 1, 2].map((channel) => {
              let min = 255,
                max = 0,
                sum = 0,
                squares = 0;
              for (let y = 315; y < 548; y++)
                for (let x = 690; x < 1084; x++) {
                  const value = pixels[(y * 1774 + x) * 4 + channel]!;
                  min = Math.min(min, value);
                  max = Math.max(max, value);
                  sum += value;
                  squares += value * value;
                }
              const count = 394 * 233,
                mean = sum / count;
              return { min, max, mean, stdev: Math.sqrt(squares / count - mean ** 2) };
            });
          };
          const reference = chest(
            await sharp("public/images/design-studio/hoodies/hoodie-black-" + side + ".png")
              .ensureAlpha()
              .raw()
              .toBuffer(),
          );
          {
            const path = garmentMaterialSrc(side, { ...project.garment, material, color });
            const bytes = await readFile("public" + path);
            expect(inventory[path as keyof typeof inventory]).toEqual({
              bytes: bytes.length,
              sha256: createHash("sha256").update(bytes).digest("hex"),
            });
            const pixels = await sharp(bytes).ensureAlpha().raw().toBuffer();
            const mask = Buffer.alloc(pixels.length / 4);
            for (let i = 0; i < mask.length; i++) mask[i] = pixels[4 * i + 3]!;
            expect(mask.equals(alpha)).toBe(true);
            const [r, g, b] = chest(pixels);
            expect(g!.stdev).toBeGreaterThan(0.35);
            if (color === "black") {
              expect(Math.abs(g!.mean - reference[1]!.mean)).toBeLessThan(1);
              expect(g!.max).toBeLessThan(28);
            } else if (color === "white") {
              expect(g!.min).toBeGreaterThan(190);
              expect(r!.max).toBeLessThan(255);
            } else {
              expect(r!.mean).toBeLessThan(g!.mean);
              expect(b!.mean).toBeGreaterThan(g!.mean);
            }
            const seam = await sharp(pixels, { raw: { width: 1774, height: 887, channels: 4 } })
              .extract({ left: 862, top: side === "front" ? 555 : 249, width: 50, height: 42 })
              .extractChannel(1)
              .raw()
              .toBuffer();
            expect(Math.min(...seam)).toBeLessThan(g!.mean * 0.9);
          }
        },
      );
  }
