import artwork from "../catalog/artwork-manifest.json";
import faces from "../editor/text-faces.json";
import extras from "./static-resources.json";
import vectorResources from "./vector-resources.json";
import cottonResources from "./cotton-resources.json";
import fleeceResources from "./fleece-resources.json";
import { cottonMaterial, fleeceMaterial } from "../editor/garment-material";
import { vectorRegistration } from "../editor/garment-parts";
import type { ProjectContent } from "./project-types";

type Source = { bytes: number; sha256: string };
const trusted = new Map<string, Source>(
  Object.entries({ ...extras, ...vectorResources, ...cottonResources, ...fleeceResources }),
);
for (const { src, byteLength, sha256 } of Object.values(artwork))
  trusted.set(src, { bytes: byteLength, sha256 });
for (const face of faces) trusted.set(face.url, face);

export async function sha256(bytes: ArrayBuffer) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, "0")).join("");
}

export function requiredResources(content: ProjectContent) {
  const paths = new Set(
    content.project.garment.registration === vectorRegistration
      ? Object.keys(vectorResources)
      : Object.keys(extras).filter((path) => path.endsWith(".png")),
  );
  // Embed every available dye, not only the active one. Offline color changes
  // and Undo use the same material resources as the initial import.
  if (content.project.garment.material === fleeceMaterial)
    for (const path of Object.keys(fleeceResources)) paths.add(path);
  if (content.project.garment.material === cottonMaterial)
    for (const path of Object.keys(cottonResources)) paths.add(path);
  for (const asset of Object.values(content.project.assets)) {
    if (asset.source.kind !== "catalog") continue;
    if (asset.mime === "font/woff2") {
      const face = faces.find((f) => f.sha256 === asset.sha256);
      if (!face) throw new Error("Unknown font resource");
      paths.add(face.url);
      paths.add(face.url.slice(0, face.url.lastIndexOf("/") + 1) + face.family + "-OFL.txt");
    } else {
      const entry = Object.values(artwork).find((a) => a.sha256 === asset.sha256);
      if (!entry) throw new Error("Unknown artwork resource");
      paths.add(entry.src);
    }
  }
  return [...paths].sort();
}

export function resourceEntry(path: string) {
  if (!trusted.has(path)) throw new Error("Unrecognized resource path");
  const name = path.slice(path.lastIndexOf("/") + 1);
  if (path.startsWith("/fonts/")) return "assets/fonts/" + name;
  if (path.includes("/hoodies/surfaces/")) return "garment/masks/" + name;
  if (Object.hasOwn(cottonResources, path) || Object.hasOwn(fleeceResources, path))
    return "garment/materials/" + name;
  if (path.includes("/hoodies/")) return "garment/originals/" + name;
  return "assets/images/" + name;
}

export async function getProjectResource(
  content: ProjectContent,
  path: string,
  signal?: AbortSignal,
): Promise<Blob> {
  signal?.throwIfAborted();
  const expected = trusted.get(path);
  if (!expected) throw new Error("Unrecognized resource path");
  let blob = content.resources.get(path);
  if (!blob) {
    const response = await fetch(path, { signal, redirect: "error", credentials: "same-origin" });
    if (!response.ok || Number(response.headers.get("content-length")) > expected.bytes)
      throw new Error("Missing project resource");
    blob = await response.blob();
  }
  if (blob.size !== expected.bytes || (await sha256(await blob.arrayBuffer())) !== expected.sha256)
    throw new Error("Resource integrity mismatch");
  signal?.throwIfAborted();
  return blob;
}

export async function validateEmbeddedResources(content: ProjectContent, signal?: AbortSignal) {
  for (const path of content.resources.keys()) await getProjectResource(content, path, signal);
}
