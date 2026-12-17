/** Build static, trusted vector colorways from the approved ONYX pattern.
 * Paths remain in the designer's units. Only the outer registration clip and
 * the subtle seam falloff are in preview pixels. No photographic layers. */
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import geometry from "../src/modules/design-studio/editor/vector-hoodie-geometry.json" with { type: "json" };
const directory = "/images/design-studio/hoodies";
const output = directory + "/fleece-v2";
const dyes = {
  black: {
    front: "#0c0c0c",
    back: "#0d0d0d",
    sheen: 0.31,
    shadow: 1.04,
    thread: 0.52,
    shade: 0.22,
  },
  white: { front: "#f6f5f2", back: "#f6f5f2", sheen: 1.35, shadow: 0.46, thread: 1, shade: 0.1 },
  blue: { front: "#245484", back: "#245484", sheen: 0.85, shadow: 0.69, thread: 0.84, shade: 0.16 },
};
// Batch neighbouring stitches into a single repeat. Small 3-unit tiles
// otherwise require hundreds of thousands of pattern paints in librsvg.
function knitTile(_, attributes, paths) {
  const repeats = Array.from(
    { length: 16 },
    (_, i) =>
      '<g transform="translate(' +
      ((i % 4) * 3.3).toFixed(2) +
      " " +
      Math.floor(i / 4) * 2.25 +
      ')">' +
      paths +
      "</g>",
  );
  return (
    '<pattern id="fleece-knit" width="13.2" height="9" ' +
    attributes +
    ">" +
    repeats.join("") +
    "</pattern>"
  );
}
const manifest = {};
await mkdir("public" + output, { recursive: true });
for (const side of ["front", "back"]) {
  const name = side === "front" ? "Front" : "Back";
  const original = await readFile(
    "public" + directory + "/vector/ONYX-Hoodie-" + name + ".svg",
    "utf8",
  );
  const { outline, parts } = geometry[side];
  const contacts = [
    "torso",
    "pocket",
    "waistband",
    "cuff-wearer-right",
    "cuff-wearer-left",
    "hood-wearer-left",
    "hood-wearer-right",
  ]
    .map((id) => parts[id])
    .filter(Boolean)
    .join(" ");
  for (const [color, dye] of Object.entries(dyes)) {
    const path = output + "/" + side + "-" + color + ".svg";
    const fabric = original
      .slice(original.indexOf("<defs>"), original.lastIndexOf("</svg>"))
      .replaceAll('id="hood-crown" x1=', 'id="crown-light" x1=')
      .replaceAll("url(#hood-crown)", "url(#crown-light)")
      .replace(
        /(stop-color|stroke)="(#ffffff|#000000)"([^>]*?opacity=")([.\d]+)"/g,
        (_, attr, ink, mid, opacity) => {
          const light = ink === "#ffffff";
          const strength = light ? (attr === "stroke" ? dye.thread : dye.sheen) : dye.shadow;
          return (
            attr + '="' + ink + '"' + mid + Math.min(1, Number(opacity) * strength).toFixed(4) + '"'
          );
        },
      )
      .replace(
        /<pattern id="fleece-knit" width="3.3" height="2.25" ([^>]+)>([\s\S]*?)<\/pattern>/,
        knitTile,
      )
      .replaceAll(
        'fill="url(#fleece-knit)" opacity=".26"',
        'fill="url(#fleece-knit)" opacity=".45"',
      );
    // Multiple narrow strokes give the turned seam a soft, local occlusion.
    const shadow = [18, 9, 4]
      .map(
        (width, i) =>
          '<use href="#seams" stroke-width="' +
          width +
          '" stroke-opacity="' +
          (dye.shade * [0.16, 0.27, 0.54][i]).toFixed(3) +
          '"/>',
      )
      .join("\n");
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="1774" height="887" viewBox="0 0 1774 887" fill="' +
      dye[side] +
      '">\n<title>ONYX fleece · ' +
      side +
      " · " +
      color +
      "</title>\n" +
      '<defs><path id="seams" d="' +
      contacts +
      '"/></defs>\n' +
      '<pattern id="material" width="1774" height="887" patternUnits="userSpaceOnUse"><rect width="1774" height="887"/>\n' +
      fabric +
      '<g fill="none" stroke="#010407" stroke-linejoin="round">' +
      shadow +
      '</g><use href="#seams" transform="translate(0 1.8)" fill="none" stroke="#fff" stroke-width=".8" stroke-opacity="' +
      (dye.thread * 0.095).toFixed(3) +
      '"/></pattern><path d="' +
      outline +
      '" fill="url(#material)"/>\n</svg>\n';
    await writeFile("public" + path, svg);
    manifest[path] = {
      bytes: Buffer.byteLength(svg),
      sha256: createHash("sha256").update(svg).digest("hex"),
    };
  }
}
await writeFile(
  "src/modules/design-studio/projects/fleece-resources.json",
  JSON.stringify(manifest, null, 2) + "\n",
);
