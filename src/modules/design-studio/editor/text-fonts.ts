import faces from "./text-faces.json";
import { activeResources } from "../projects/active-resources";
import type { AssetRecord, FontRecord, EditorProject } from "./document";

export interface StudioFont {
  id: string;
  name: string;
  category: "sans" | "display" | "mono" | "serif" | "hand";
  languages: readonly ("en" | "ar")[];
  weights: readonly number[];
  italic: boolean;
}
const allWeights = [100, 200, 300, 400, 500, 600, 700, 800, 900];
export const textFonts: readonly StudioFont[] = [
  {
    id: "black-ops-one",
    name: "Black Ops One",
    category: "display",
    languages: ["en"],
    weights: [400],
    italic: false,
  },
  {
    id: "playfair-display",
    name: "Playfair Display",
    category: "serif",
    languages: ["en"],
    weights: [400, 500, 600, 700, 800, 900],
    italic: true,
  },
  {
    id: "caveat",
    name: "Caveat",
    category: "hand",
    languages: ["en"],
    weights: [400, 500, 600, 700],
    italic: false,
  },
  {
    id: "reem-kufi",
    name: "Reem Kufi",
    category: "display",
    languages: ["ar", "en"],
    weights: [400, 500, 600, 700],
    italic: false,
  },
  {
    id: "aref-ruqaa",
    name: "Aref Ruqaa",
    category: "hand",
    languages: ["ar", "en"],
    weights: [400, 700],
    italic: false,
  },
  {
    id: "inter",
    name: "Inter",
    category: "sans",
    languages: ["en"],
    weights: allWeights,
    italic: true,
  },
  {
    id: "space-grotesk",
    name: "Space Grotesk",
    category: "sans",
    languages: ["en"],
    weights: [300, 400, 500, 600, 700],
    italic: false,
  },
  {
    id: "oswald",
    name: "Oswald",
    category: "display",
    languages: ["en"],
    weights: [200, 300, 400, 500, 600, 700],
    italic: false,
  },
  {
    id: "ibm-plex-mono",
    name: "IBM Plex Mono",
    category: "mono",
    languages: ["en"],
    weights: [400, 700],
    italic: true,
  },
  {
    id: "noto-sans-arabic",
    name: "Noto Sans Arabic",
    category: "sans",
    languages: ["ar", "en"],
    weights: allWeights,
    italic: false,
  },
  {
    id: "alexandria",
    name: "Alexandria",
    category: "display",
    languages: ["ar"],
    weights: allWeights,
    italic: false,
  },
  {
    id: "amiri",
    name: "Amiri",
    category: "serif",
    languages: ["ar", "en"],
    weights: [400, 700],
    italic: true,
  },
  {
    id: "cairo",
    name: "Cairo",
    category: "sans",
    languages: ["ar", "en"],
    weights: [200, 300, 400, 500, 600, 700, 800, 900],
    italic: false,
  },
  {
    id: "anton",
    name: "Anton",
    category: "display",
    languages: ["en"],
    weights: [400],
    italic: false,
  },
  {
    id: "changa",
    name: "Changa",
    category: "display",
    languages: ["ar", "en"],
    weights: [200, 300, 400, 500, 600, 700, 800],
    italic: false,
  },
  {
    id: "bebas-neue",
    name: "Bebas Neue",
    category: "display",
    languages: ["en"],
    weights: [400],
    italic: false,
  },
  {
    id: "lemonada",
    name: "Lemonada",
    category: "hand",
    languages: ["ar", "en"],
    weights: [300, 400, 500, 600, 700],
    italic: false,
  },
  {
    id: "archivo-black",
    name: "Archivo Black",
    category: "sans",
    languages: ["en"],
    weights: [400],
    italic: false,
  },
  {
    id: "lalezar",
    name: "Lalezar",
    category: "display",
    languages: ["ar", "en"],
    weights: [400],
    italic: false,
  },
  {
    id: "league-spartan",
    name: "League Spartan",
    category: "sans",
    languages: ["en"],
    weights: allWeights,
    italic: false,
  },
  {
    id: "el-messiri",
    name: "El Messiri",
    category: "display",
    languages: ["ar", "en"],
    weights: [400, 500, 600, 700],
    italic: false,
  },
  {
    id: "cinzel",
    name: "Cinzel",
    category: "serif",
    languages: ["en"],
    weights: [400, 500, 600, 700, 800, 900],
    italic: false,
  },
  {
    id: "noto-kufi-arabic",
    name: "Noto Kufi Arabic",
    category: "sans",
    languages: ["ar", "en"],
    weights: allWeights,
    italic: false,
  },
  {
    id: "unbounded",
    name: "Unbounded",
    category: "display",
    languages: ["en"],
    weights: [200, 300, 400, 500, 600, 700, 800, 900],
    italic: false,
  },
  {
    id: "noto-naskh-arabic",
    name: "Noto Naskh Arabic",
    category: "serif",
    languages: ["ar", "en"],
    weights: [400, 500, 600, 700],
    italic: false,
  },
  {
    id: "bungee",
    name: "Bungee",
    category: "display",
    languages: ["en"],
    weights: [400],
    italic: false,
  },
  {
    id: "pacifico",
    name: "Pacifico",
    category: "hand",
    languages: ["en"],
    weights: [400],
    italic: false,
  },
  {
    id: "kalam",
    name: "Kalam",
    category: "hand",
    languages: ["en"],
    weights: [400, 700],
    italic: false,
  },
];
export function studioFont(id: string) {
  const found = textFonts.find((f) => f.id === id);
  if (!found) throw new Error("Unknown studio font");
  return found;
}
export function closestWeight(font: StudioFont, weight: number) {
  return font.weights.reduce((best, n) =>
    Math.abs(n - weight) < Math.abs(best - weight) ? n : best,
  );
}
export function textFontFamily(id: string) {
  return '"ONYX Studio ' + studioFont(id).id + '"';
}
const arabic = /\p{Script_Extensions=Arabic}/u;
const arabicRange =
  "U+0600-06FF,U+0750-077F,U+0870-08FF,U+200C-200F,U+FB50-FDFF,U+FE70-FEFF,U+10E60-10EFF,U+1EE00-1EEFF";
const latinRange =
  "U+0000-05FF,U+1D00-1EFF,U+2000-206F,U+20A0-20CF,U+2100-214F,U+2190-22FF,U+FEFF,U+FFFD";
type Face = (typeof faces)[number];
const latinFallback = "inter";
const arabicFallback = "noto-sans-arabic";
const arabicItalicFallback = "amiri";
const sharedFamilies = new Set([latinFallback, arabicFallback, arabicItalicFallback]);
function resources(id: string, style: "normal" | "italic", text: string) {
  const font = studioFont(id);
  if (style === "italic" && !font.italic) throw new Error("Unavailable font style");
  const forScript = (script: "ar" | "en") => {
    const family = font.languages.includes(script)
      ? id
      : script === "en"
        ? latinFallback
        : style === "italic"
          ? arabicItalicFallback
          : arabicFallback;
    return faces.filter((f) => f.family === family && f.script === script && f.style === style);
  };
  return [
    ...forScript("en"),
    ...(arabic.test(text) || font.languages.includes("ar") ? forScript("ar") : []),
  ];
}
const faceId = (f: Face) => "face-" + f.sha256.slice(0, 32);
export function fontManifest(id: string) {
  const f = studioFont(id);
  const members = [
    ...new Set([
      ...resources(id, "normal", "ع"),
      ...(f.italic ? resources(id, "italic", "ع") : []),
    ]),
  ];
  const assets: Record<string, AssetRecord> = {};
  for (const face of members) {
    const assetId = faceId(face);
    assets[assetId] = {
      id: assetId,
      sha256: face.sha256,
      mime: "font/woff2",
      byteLength: face.bytes,
      pixels: null,
      source: { kind: "catalog", ref: { id: assetId, revision: "studio-fonts-1" } },
    };
  }
  const primary = members.find((face) => face.family === id)!;
  const record: FontRecord = {
    id,
    assetId: faceId(primary),
    family: f.name,
    version: "1." + members.map((face) => face.sha256.slice(0, 12)).join("."),
    license: "OFL-1.1",
    redistributable: true,
  };
  return { assets, record };
}
export function verifiedTextFont(project: EditorProject, id: string) {
  try {
    const { assets, record } = fontManifest(id),
      declared = project.fonts[id];
    return (
      declared?.assetId === record.assetId &&
      declared.version === record.version &&
      Object.values(assets).every(
        (a) =>
          project.assets[a.id]?.sha256 === a.sha256 &&
          project.assets[a.id]?.byteLength === a.byteLength,
      )
    );
  } catch {
    return false;
  }
}
const decoded = new Map<string, Promise<void>>();
const ready = new Set<string>();
// Multiple CSS family aliases can point to the same fallback. Only retain
// verified buffers for the three shared families, including in-flight requests.
const sharedBytes = new Map<string, Promise<ArrayBuffer>>();
async function readFace(face: Face, embedded: ReadonlyMap<string, Blob>) {
  const source =
    embedded.get(face.url) ??
    (await fetch(face.url, { credentials: "same-origin", redirect: "error" }));
  if (source instanceof Response && !source.ok) throw new Error("Studio font unavailable");
  const buffer = await source.arrayBuffer();
  const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", buffer))]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
  if (buffer.byteLength !== face.bytes || digest !== face.sha256)
    throw new Error("Studio font integrity mismatch");
  return buffer;
}
function fontBytes(face: Face, embedded: ReadonlyMap<string, Blob>) {
  if (!sharedFamilies.has(face.family)) return readFace(face, embedded);
  const shared = sharedBytes.get(face.sha256);
  if (shared) return shared;
  const request = readFace(face, embedded).catch((error: unknown) => {
    sharedBytes.delete(face.sha256);
    throw error;
  });
  sharedBytes.set(face.sha256, request);
  return request;
}
const key = (id: string, face: Face) => id + "/" + face.sha256;
function loadFace(id: string, face: Face, embedded = activeResources()) {
  const k = key(id, face);
  const existing = decoded.get(k);
  if (existing) return existing;
  const promise = (async () => {
    const buffer = await fontBytes(face, embedded);
    const font = new FontFace("ONYX Studio " + id, buffer, {
      style: face.style,
      weight: face.weight,
      unicodeRange: face.script === "ar" ? arabicRange : latinRange,
    });
    document.fonts.add(await font.load());
    ready.add(k);
  })().catch((error: unknown) => {
    decoded.delete(k);
    throw error;
  });
  decoded.set(k, promise);
  return promise;
}
export async function loadTextFont(
  id: string,
  style: "normal" | "italic" = "normal",
  text = "",
  embedded = activeResources(),
) {
  await Promise.all(resources(id, style, text).map((f) => loadFace(id, f, embedded)));
}

/** Previews request one script at one weight. Placed text still loads the full face set. */
export async function loadPresetFont(
  id: string,
  style: "normal" | "italic",
  script: "en" | "ar",
  weight: number,
) {
  const face = resources(id, style, script === "ar" ? "خ" : "A").find((candidate) => {
    if (candidate.script !== script) return false;
    const [min, max = min] = candidate.weight.split(" ").map(Number);
    const target =
      candidate.family === id ? weight : closestWeight(studioFont(candidate.family), weight);
    return target >= min! && target <= max!;
  });
  if (!face) throw new Error("Preset sample unavailable");
  await loadFace(id, face);
}
export function textFontReady(id: string, style: "normal" | "italic", text: string) {
  const font = textFonts.find((f) => f.id === id);
  if (!font || (style === "italic" && !font.italic)) return false;
  return resources(id, style, text).every((f) => ready.has(key(id, f)));
}
