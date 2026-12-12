/**
 * Offline only. Run `node scripts/derive-cotton-material.mjs` after deriving
 * the registered cuts. No Studio runtime or customer upload passes through here.
 */
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { Buffer } from "node:buffer";
import sharp from "sharp";
import profiles from "../src/modules/design-studio/editor/cotton-material.json" with { type: "json" };
import geometry from "../src/modules/design-studio/editor/vector-hoodie-geometry.json" with { type: "json" };
import surfaces from "../src/modules/design-studio/editor/hoodie-surfaces.json" with { type: "json" };

const width = 1774,
  height = 887;
const root = "/images/design-studio/hoodies";
const output = root + "/cotton-v1";
const manifest = {};
await mkdir("public" + output, { recursive: true });

async function materialMap(side) {
  const { data: photo, info } = await sharp("public" + root + "/hoodie-black-" + side + ".png")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width !== width || info.height !== height || info.channels !== 4)
    throw new Error("Unregistered material reference");
  // The deep lining is visible inside the hood, but excluded from artwork by
  // the separate surface path. The vector outline alone supplies display alpha.
  const mask = (path) =>
    sharp(
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="1774" height="887"><path d="' +
          path +
          '"/></svg>',
      ),
    ).extractChannel("alpha");
  const alpha = await mask(geometry[side].outline).raw().toBuffer();
  const lining =
    side === "front" ? await mask(surfaces.frontOpening).blur(2).raw().toBuffer() : null;

  // Project only diffuse intensity. Reject transparent RGB and extend nearest
  // interior samples across the small cut/photo discrepancies before filtering.
  const luma = Buffer.alloc(alpha.length);
  const valid = new Uint8Array(alpha.length);
  for (let i = 0; i < alpha.length; ++i) {
    const p = i * 4;
    if (photo[p + 3] < 248) continue;
    valid[i] = 1;
    luma[i] = Math.min(
      255,
      Math.round(6 * (0.2126 * photo[p] + 0.7152 * photo[p + 1] + 0.0722 * photo[p + 2])),
    );
  }
  for (let radius = 1; radius <= 12; ++radius) {
    for (let i = width; i < alpha.length - width; ++i) {
      if (valid[i]) continue;
      for (const neighbor of [i - width, i + width, i - 1, i + 1]) {
        if (valid[neighbor] && valid[neighbor] <= radius) {
          valid[i] = radius + 1;
          luma[i] = luma[neighbor];
          break;
        }
      }
    }
  }
  if (alpha.some((a, i) => a && !valid[i])) throw new Error("Photo and cut no longer align");
  // Keep the 6x precision until after separating the stitch shadows from the
  // high-frequency weave. A global blur of the black dye would posterize white.
  const smooth = await sharp(luma, { raw: { width, height, channels: 1 } })
    .blur(1.35)
    .extractChannel(0)
    .raw()
    .toBuffer();
  return { alpha, luma, smooth, lining };
}

for (const side of ["front", "back"]) {
  const { alpha, luma, smooth, lining } = await materialMap(side);
  const median = side === "front" ? 15 : 16;
  for (const [color, profile] of Object.entries(profiles)) {
    const pixels = Buffer.alloc(4 * alpha.length);
    const dye = profile.swatch
      .slice(1)
      .match(/../g)
      .map((hex) => parseInt(hex, 16));
    if (color === "black") dye.fill(median);
    const mid = dye[1];
    for (let i = 0; i < alpha.length; ++i) {
      if (!alpha[i]) continue;
      // Separate soft fill from high-contrast contact seams to avoid a
      // mottled dye when amplifying the very dark reference for the white.
      const shift = smooth[i] / 6 - median;
      const strength = Math.min(1, Math.max(0, (Math.abs(shift) - 1.4) / 3.2));
      const contrast = profile.diffuse + strength * (profile.contact - profile.diffuse);
      const shade = contrast * shift + (profile.detail * (luma[i] - smooth[i])) / 6;
      const range = shade < 0 ? profile.shadow : profile.light;
      const response = range * Math.tanh(shade / range);
      for (let c = 0; c < 3; c++) {
        // Shadows stay in the dye's hue. Highlights become slightly less saturated.
        const weight = shade < 0 ? dye[c] / mid : 0.6 + (0.4 * dye[c]) / mid;
        const depth = 1 - (lining ? (profile.depth * lining[i]) / 255 : 0);
        pixels[4 * i + c] = Math.round((dye[c] + weight * response) * depth);
      }
      pixels[4 * i + 3] = alpha[i];
    }
    const path = output + "/" + side + "-" + color + ".webp";
    const bytes = await sharp(pixels, { raw: { width, height, channels: 4 } })
      .webp({ lossless: true, effort: 5 })
      .toBuffer();
    await writeFile("public" + path, bytes);
    manifest[path] = {
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
  }
}
await writeFile(
  "src/modules/design-studio/projects/cotton-resources.json",
  JSON.stringify(manifest, null, 2) + "\n",
);
