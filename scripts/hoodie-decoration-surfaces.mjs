import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { Buffer } from "node:buffer";
import sharp from "sharp";

const root = new URL("../public/images/design-studio/hoodies/", import.meta.url);
const profile = JSON.parse(
  await readFile(
    new URL("../src/modules/design-studio/editor/hoodie-surfaces.json", import.meta.url),
    "utf8",
  ),
);
const { width, height } = profile;
await mkdir(new URL("surfaces/", root), { recursive: true });
for (const side of ["front", "back"]) {
  const name = "hoodie-black-" + side + ".png";
  const original = await readFile(new URL(name, root));
  if (createHash("sha256").update(original).digest("hex") !== profile[side])
    throw new Error("Unregistered " + side + " source");
  const { data: alpha, info } = await sharp(original)
    .extractChannel("alpha")
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width !== width || info.height !== height)
    throw new Error("Invalid native registration");
  // Photo opacity fluctuates across fully covered fabric (typically 252–253).
  // Use material occupancy away from the boundary and preserve its antialiased transition.
  const coverage = Buffer.alloc(width * height);
  for (let y = 2; y < height - 2; y++)
    for (let x = 2; x < width - 2; x++) {
      const i = y * width + x;
      let low = 255,
        high = 0;
      for (let row = -2; row <= 2; row++)
        for (let col = -2; col <= 2; col++) {
          const value = alpha[i + row * width + col];
          low = Math.min(low, value);
          high = Math.max(high, value);
        }
      coverage[i] =
        low >= 128 ? 255 : high < 128 ? 0 : Math.min(255, Math.round((alpha[i] * 255) / 253));
    }
  const mask = sharp({ create: { width, height, channels: 3, background: "white" } }).joinChannel(
    coverage,
    { raw: { width, height, channels: 1 } },
  );
  const base = await mask.png().toBuffer();
  const output = sharp(base);
  if (side === "front") {
    const cut = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
        width +
        '" height="' +
        height +
        '"><path d="' +
        profile.frontOpening +
        '"/></svg>',
    );
    output.composite([{ input: cut, blend: "dest-out" }]);
  }
  await output
    .png({ compressionLevel: 9 })
    .toFile(fileURLToPath(new URL("surfaces/" + name, root)));
}
