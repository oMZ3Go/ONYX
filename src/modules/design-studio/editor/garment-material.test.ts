import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { expect, it } from "vitest";
import { fixtureStudioCatalog } from "../catalog/fixtures";
import { requiredResources } from "../projects/project-resources";
import inventory from "../projects/cotton-resources.json";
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
  expect(material).toBe("cotton-v1");
  const historical = parseEditorProject({ ...project, garment });
  const content = { project: historical, originals: new Map(), resources: new Map() };
  expect(garmentMaterialSrc("front", historical.garment)).toMatch(/ONYX-Hoodie-Front\.svg$/);
  expect(requiredResources(content)).toHaveLength(6);
  expect(requiredResources({ ...content, project })).toHaveLength(12);
  expect(() =>
    parseEditorProject({ ...project, garment: { ...garment, material: "unknown" } }),
  ).toThrow("garment.material");
});

for (const side of ["front", "back"] as const) {
  it(
    side +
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
      const chest = async (input: Buffer) => {
        const { channels } = await sharp(input)
          .extract({ left: 690, top: 315, width: 394, height: 233 })
          .png()
          .toBuffer()
          .then((region) => sharp(region).stats());
        return channels.slice(0, 3).map(({ min, mean, max, stdev }) => ({ min, mean, max, stdev }));
      };
      const reference = await chest(
        await readFile("public/images/design-studio/hoodies/hoodie-black-" + side + ".png"),
      );
      for (const color of ["black", "white", "blue"] as const) {
        const path = garmentMaterialSrc(side, { ...project.garment, color });
        const bytes = await readFile("public" + path);
        expect(inventory[path as keyof typeof inventory]).toEqual({
          bytes: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
        });
        const mask = await sharp(bytes).extractChannel("alpha").raw().toBuffer();
        expect(mask.equals(alpha)).toBe(true);
        const [r, g, b] = await chest(bytes);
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
        const seam = await sharp(bytes)
          .extract({ left: 862, top: side === "front" ? 555 : 249, width: 50, height: 42 })
          .extractChannel(1)
          .raw()
          .toBuffer();
        expect(Math.min(...seam)).toBeLessThan(g!.mean * 0.9);
      }
    },
  );
}
