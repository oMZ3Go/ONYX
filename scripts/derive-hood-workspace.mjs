// Derive a preview-only back from the original layered fleece cuts. Never
// change the versioned project assets or their integrity hashes.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const editor = resolve("src/modules/design-studio/editor");
const base = resolve("public/images/design-studio/hoodies");
const { back } = JSON.parse(await readFile(resolve(editor, "vector-hoodie-geometry.json"), "utf8"));
const target = resolve(base, "hood-workspace");
await mkdir(target, { recursive: true });
let cuts;
for (const color of ["black", "blue", "white"]) {
  const name = "back-" + color + ".svg";
  const source = await readFile(resolve(base, "fleece-v2", name), "utf8");
  const torso = source
    .match(/<path d="([^"]+)" id="torso-cut"/)[1]
    .replace(/[0-9.]+/g, (n) => String(Number(((Number(n) * 1774) / 1050).toFixed(3))));
  const [, left, neck, right] = torso.match(/^M([\d. ]+)(Q[\d.]+ [\d.]+ )([\d.]+ [\d.]+)C/);
  const a = back.surface.indexOf(right),
    b = back.surface.lastIndexOf(left);
  if (a < 0 || b <= a) throw Error("Rear shoulder registration changed");
  const body = "M" + back.surface.slice(a, b + left.length) + neck + right + "Z";
  const seams =
    torso +
    Object.entries(back.parts)
      .filter(([id]) => !id.startsWith("hood") && id !== "torso")
      .map(([, path]) => path)
      .join("");
  const result = source
    .replace(/ {4}<g id="hood-shadow"[\s\S]+?(?= {2}<\/g>\s+<g id="artwork-back")/, "")
    .replace(/id="seams" d="[^"]+"/, 'id="seams" d="' + seams + '"')
    .replace(
      /<path d="[^"]+" fill="url\(#material\)"/,
      '<path d="' + body + '" fill="url(#material)"',
    );
  if (result.includes('<g id="hood-') || !result.includes(body) || !result.includes(seams))
    throw Error("Incomplete material separation");
  // Registered preview pixels, not a production pattern. The open crown
  // terminates at the same two shoulder points as the continuous torso cut.
  const lift = 176;
  const edge =
    "C671 103 662 -22 716 -103C757 -159 826 -170 887 -170C948 -170 1017 -159 1058 -103C1112 -22 1103 103 1081.582 151.973";
  // Soft outward fold down each side, gently gathered at the seam.
  const openOutline = body.slice(0, body.lastIndexOf("Q")) + edge + "Z";
  const openHood = ("M" + left + edge + "Q886.155 119.956 " + left + "Z").replace(
    /([\d.]+) (-?[\d.]+)/g,
    (_, x, y) => x + " " + Number((Number(y) + lift).toFixed(3)),
  );
  const dye = source.match(/<svg [^>]+fill="(#[\da-f]+)"/i)[1];
  const white = color === "white";
  const hood = `<svg xmlns="http://www.w3.org/2000/svg" width="1774" height="887" viewBox="0 0 1774 887">
  <defs>
   <clipPath id="cut"><path d="${openHood}"/></clipPath>
   <linearGradient id="round">
    <stop stop-color="#030911" stop-opacity=".37"/>
    <stop offset=".08" stop-color="#030911" stop-opacity=".15"/>
    <stop offset=".28" stop-color="white" stop-opacity=".037"/>
    <stop offset=".485" stop-color="#081524" stop-opacity=".12"/>
    <stop offset=".52" stop-color="white" stop-opacity=".021"/>
    <stop offset=".78" stop-color="white" stop-opacity=".049"/>
    <stop offset="1" stop-color="#061323" stop-opacity=".33"/>
   </linearGradient>
   <linearGradient id="fall" x2="0" y2="1">
    <stop stop-color="white" stop-opacity=".09"/><stop offset=".4" stop-color="white" stop-opacity="0"/>
    <stop offset=".82" stop-color="#000818" stop-opacity=".05"/><stop offset="1" stop-color="#030810" stop-opacity=".27"/>
   </linearGradient>
   <filter id="soft" x="-35%" width="170%"><feGaussianBlur stdDeviation="7"/></filter>
   <path id="seam" d="M887 6C883 110 891 213 887 313"/>
  </defs>
  <!-- Opaque seam allowance conceals subpixel antialiasing between the two SVGs. -->
  <path d="M692 328Q886.155 295.956 1081 328" stroke="${dye}" stroke-width="6" fill="none"/>
  <g clip-path="url(#cut)">
    <path d="${openHood}" fill="${dye}"/>
    <path d="${openHood}" fill="url(#round)"/><path d="${openHood}" fill="url(#fall)"/>
    <g fill="none" stroke-linecap="round" filter="url(#soft)">
      <path d="M686 307Q739 264 755 165M1079 298Q1014 241 1024 155M731 337Q803 305 827 218M1033 330Q985 296 967 241" stroke="#010714" stroke-width="16" opacity="${white ? 0.13 : 0.25}"/>
      <path d="M695 307Q729 233 730 181M1051 319Q1019 257 1044 192M772 301Q805 258 810 217" stroke="white" stroke-width="9" opacity=".06"/>
    </g>
    <g fill="none"><use href="#seam" stroke="#03060f" stroke-opacity=".16" stroke-width="5"/><use href="#seam" stroke="white" stroke-opacity=".115" stroke-width="1.45" transform="translate(-2)"/>
    <use href="#seam" stroke="#070a0d" stroke-opacity=".24" stroke-width="1.5"/>
    <use href="#seam" stroke="white" stroke-dasharray="3 2" stroke-opacity=".14" transform="translate(4)"/>
    <path d="M690 321Q886 289 1083 321" stroke="#01030a" stroke-opacity=".25" stroke-width="3"/>
    <path d="M690 319Q886 287 1083 319" stroke="white" stroke-dasharray="3 2" stroke-opacity=".18"/></g>
  </g></svg>`;
  await writeFile(resolve(target, "open-" + color + ".svg"), hood);
  const paths = JSON.stringify({ torso, body, openHood, openOutline, lift }, null, 2) + "\n";
  if (cuts && cuts !== paths) throw Error("Dyes have different cuts");
  cuts = paths;
  await writeFile(resolve(target, name), result);
}
await writeFile(resolve(editor, "hood-body.json"), cuts);
