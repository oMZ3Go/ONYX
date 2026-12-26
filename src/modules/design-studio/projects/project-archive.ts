import { vectorRegistration } from "../editor/garment-parts";
import geometry from "../editor/vector-hoodie-geometry.json";
import atlas from "../editor/black-hoodie-continuation-atlas.json";
import edges from "../editor/black-hoodie-edge-profile.json";
import rigid from "../editor/black-hoodie-rigid-profile.json";
import surfaces from "../editor/hoodie-surfaces.json";
import { currentWrapMapping, type AssetRecord, type EditorProject } from "../editor/document";
import { torsoBand } from "../editor/seam-mapping";
import { displayFileName, inspectRaster } from "../editor/upload-policy";
import { parseEditorProject } from "../editor/validation";
import { stickerDefinition } from "../editor/vector-catalog";
import { vectorDrawing } from "../editor/vector-paths";
import type { StudioCatalog } from "../types";
import { OxError, readStoredZip, writeStoredZip } from "./ox-zip";
import { elementDirectory, archiveLimits } from "./project-paths";
import { elementFrame, renderProjectFiles } from "./project-render";
import {
  getProjectResource,
  requiredResources,
  resourceEntry,
  sha256,
  validateEmbeddedResources,
} from "./project-resources";
import { validateProjectContent, type ProjectContent } from "./project-types";

const sides = ["front", "back"] as const;
const checksums = "integrity/checksums.json";
const json = (value: unknown) => new Blob([JSON.stringify(value)], { type: "application/json" });
const corrupt = (): never => {
  throw new OxError("corrupt");
};
function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function projectName(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value ||
    value.trim() !== value ||
    value.length > 120 ||
    /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value)
  )
    return corrupt();
  return value;
}
function fileOf(files: ReadonlyMap<string, Blob>, path: string) {
  return files.get(path) ?? corrupt();
}
async function readJson(files: ReadonlyMap<string, Blob>, path: string): Promise<unknown> {
  const blob = fileOf(files, path);
  if (blob.size > archiveLimits.jsonBytes) throw new OxError("budget");
  const parsed: unknown = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(await blob.arrayBuffer()),
  );
  function inspect(value: unknown, depth: number) {
    if (depth > 48 || (typeof value === "number" && !Number.isFinite(value))) corrupt();
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      if (["__proto__", "constructor", "prototype"].includes(key)) corrupt();
      inspect(child, depth + 1);
    }
  }
  inspect(parsed, 0);
  return parsed;
}
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((item, i) => same(item, b[i]));
  if (!isRecord(a) || !isRecord(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]))
  );
}
function localPath(asset: AssetRecord) {
  const ext = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "font/woff2": "woff2",
  }[asset.mime];
  return "assets/images/" + asset.id + "." + ext;
}
function metadata(content: ProjectContent) {
  const resources = requiredResources(content).map((url) => ({ url, path: resourceEntry(url) }));
  const originals = Array.from(content.originals, ([id, { name, listed }]) => ({
    id,
    name,
    listed: listed !== false,
    path: localPath(content.project.assets[id]!),
  })).sort((a, b) => (a.id < b.id ? -1 : 1));
  return { resources, originals };
}
function auxiliary(project: EditorProject) {
  const files = new Map<string, unknown>();
  files.set(
    "garment/registration.json",
    project.garment.registration === vectorRegistration
      ? {
          registration: vectorRegistration,
          mapping: currentWrapMapping,
          unit: "preview-px",
          width: 1774,
          height: 887,
          sides: geometry,
          torsoBand,
          edges,
          rigid,
          atlas,
        }
      : {
          mapping: currentWrapMapping,
          unit: "preview-px",
          width: surfaces.width,
          height: surfaces.height,
          surfaces,
          torsoBand,
          edges,
          rigid,
          atlas,
        },
  );
  const vectors = [];
  for (const side of sides)
    for (const id of project.sides[side].layerOrder) {
      const object = project.sides[side].objectsById[id]!;
      if (object.kind === "shape" || object.kind === "sticker")
        vectors.push({
          id,
          drawing: vectorDrawing(object),
          ...(object.kind === "sticker"
            ? { definition: stickerDefinition(object.sticker.id) }
            : {}),
        });
    }
  if (vectors.length) files.set("assets/vectors/definitions.json", vectors);
  return files;
}
function mime(path: string) {
  if (path.endsWith(".svg")) return "image/svg+xml";
  if (path.endsWith(".json")) return "application/json";
  if (path.endsWith(".woff2")) return "font/woff2";
  if (path.endsWith(".txt")) return "text/plain";
  if (path.endsWith(".jpg")) return "image/jpeg";
  if (path.endsWith(".webp")) return "image/webp";
  return "image/png";
}
function manifest(
  content: ProjectContent,
  name: string,
  exportedAt: string,
  files: ReadonlyMap<string, Blob>,
) {
  const p = content.project;
  const editedImages = Object.values(p.sides).some((side) =>
    Object.values(side.objectsById).some(
      (layer) =>
        (layer.kind === "image" || layer.kind === "artwork") &&
        (layer.imageEdit || (layer.kind === "artwork" && layer.crop)),
    ),
  );
  const aligned = Object.values(p.sides).some((side) =>
    Object.values(side.objectsById).some((o) =>
      o.kind === "shape"
        ? o.stroke?.alignment
        : o.kind === "text" && o.typography?.stroke?.alignment,
    ),
  );
  const scaledText = Object.values(p.sides).some((side) =>
    Object.values(side.objectsById).some(
      (layer) =>
        layer.kind === "text" &&
        (layer.typography?.scaleX !== undefined || layer.typography?.scaleY !== undefined),
    ),
  );
  return {
    format: "onyx-editable-project",
    version: 1,
    documentSchema: 2,
    application: "ONYX Studio Phase 03.2",
    projectId: p.id,
    name,
    createdAt: p.createdAt,
    modifiedAt: p.updatedAt,
    exportedAt,
    garment: p.garment,
    ...(p.review ? { review: p.review } : {}),
    catalogRevision: p.catalogRevision,
    checksums,
    coordinateSystem: {
      unit: "preview-px",
      origin: "top-left",
      x: "right",
      y: "down",
      anchor: "center",
      rotation: "clockwise-degrees",
      transformOrder: ["local-flip-and-scale", "rotate", "translate"],
    },
    rendering: {
      width: surfaces.width,
      height: surfaces.height,
      registration: "garment/registration.json",
      clip: "registered-fabric",
      mapping: currentWrapMapping,
    },
    requirements: [
      "ONYX document v2",
      "studio-preview-1",
      "ZIP32 STORE",
      "embedded OFL fonts",
      ...(p.garment.material ? [p.garment.material] : []),
      ...(editedImages ? ["imageEdit v1"] : []),
      ...(scaledText ? ["textScale v1"] : []),
      ...(aligned ? ["strokeAlignment v1"] : []),
      ...(Object.keys(p.assets).some((id) => id.startsWith("master-")) ? ["rgbaMaster v1"] : []),
    ],
    ...metadata(content),
    files: [...files.keys()]
      .filter((p) => p !== "manifest.json" && p !== checksums)
      .sort()
      .map((path) => ({ path, bytes: files.get(path)!.size, mime: mime(path) })),
  };
}

export async function exportOx(
  content: ProjectContent,
  name: string,
  emit?: (message: string) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  projectName(name);
  signal?.throwIfAborted();
  const resources = new Map<string, Blob>();
  for (const path of requiredResources(content)) {
    emit?.(resourceEntry(path));
    resources.set(path, await getProjectResource(content, path, signal));
  }
  const packed = { ...content, resources };
  const files = await renderProjectFiles(packed, emit, signal);
  files.set("design.json", json(content.project));
  for (const [path, data] of auxiliary(content.project)) files.set(path, json(data));
  for (const [path, blob] of resources) files.set(resourceEntry(path), blob);
  for (const [id, asset] of content.originals)
    files.set(localPath(content.project.assets[id]!), asset.blob);
  files.set("manifest.json", json(manifest(content, name, new Date().toISOString(), files)));
  const hashes: Record<string, string> = Object.create(null);
  for (const [path, blob] of files) {
    signal?.throwIfAborted();
    hashes[path] = await sha256(await blob.arrayBuffer());
  }
  files.set(checksums, json(hashes));
  emit?.(checksums);
  return writeStoredZip(files, signal);
}

export async function importOx(
  archive: Blob,
  catalog: StudioCatalog,
  signal?: AbortSignal,
): Promise<{ name: string; content: ProjectContent }> {
  const files = await readStoredZip(archive, signal);
  const header = await readJson(files, "manifest.json");
  if (!isRecord(header) || header.format !== "onyx-editable-project") return corrupt();
  if (header.version !== 1 || header.documentSchema !== 2) throw new OxError("version");
  const name = projectName(header.name);
  const exportedAt = header.exportedAt;
  if (
    typeof exportedAt !== "string" ||
    !Number.isFinite(Date.parse(exportedAt)) ||
    new Date(exportedAt).toISOString() !== exportedAt
  )
    return corrupt();
  const hashes = await readJson(files, checksums);
  if (!isRecord(hashes) || Object.keys(hashes).length !== files.size - 1) return corrupt();
  for (const [path, blob] of files) {
    signal?.throwIfAborted();
    if (path !== checksums && hashes[path] !== (await sha256(await blob.arrayBuffer()))) corrupt();
  }
  const document = await readJson(files, "design.json");
  if (isRecord(document) && document.schemaVersion !== 2) throw new OxError("version");
  const project = parseEditorProject(document);
  const originals = new Map<string, { name: string; blob: Blob; listed: boolean }>();
  const resources = new Map<string, Blob>();
  const content = { project, originals, resources };
  const expected = new Set(["manifest.json", "design.json", checksums]);
  if (!Array.isArray(header.originals)) return corrupt();
  for (const original of header.originals) {
    if (
      !isRecord(original) ||
      typeof original.id !== "string" ||
      typeof original.name !== "string" ||
      typeof original.listed !== "boolean" ||
      displayFileName(original.name) !== original.name
    )
      return corrupt();
    const asset = project.assets[original.id];
    if (!asset || asset.source.kind !== "local" || originals.has(original.id)) return corrupt();
    const path = localPath(asset);
    const blob = fileOf(files, path);
    originals.set(original.id, {
      name: original.name,
      blob: blob.slice(0, blob.size, asset.mime),
      listed: original.listed,
    });
    expected.add(path);
  }
  await validateProjectContent(content, catalog);
  for (const url of requiredResources(content)) {
    const path = resourceEntry(url);
    const blob = fileOf(files, path);
    resources.set(url, blob.slice(0, blob.size, mime(path)));
    expected.add(path);
  }
  await validateEmbeddedResources(content, signal);
  if (!same(header, manifest(content, name, exportedAt, files))) return corrupt();
  for (const [path, data] of auxiliary(project)) {
    if (!same(await readJson(files, path), JSON.parse(JSON.stringify(data)))) corrupt();
    expected.add(path);
  }
  const inspectPng = async (path: string, width: number, height: number) => {
    signal?.throwIfAborted();
    const info = inspectRaster(await fileOf(files, path).arrayBuffer(), archiveLimits.entryBytes);
    if (info.mime !== "image/png" || info.width !== width || info.height !== height) corrupt();
    expected.add(path);
  };
  await inspectPng("previews/thumbnail.png", 768, 192);
  for (const side of sides) {
    await inspectPng("previews/" + side + ".png", surfaces.width, surfaces.height);
    await inspectPng("artwork/" + side + ".png", surfaces.width, surfaces.height);
    if (project.garment.registration === vectorRegistration) {
      await inspectPng("garment/base/" + side + ".png", surfaces.width, surfaces.height);
      await inspectPng("garment/masks/" + side + ".png", surfaces.width, surfaces.height);
    }
    for (const [layerIndex, id] of project.sides[side].layerOrder.entries()) {
      const object = project.sides[side].objectsById[id]!;
      const directory = elementDirectory(id);
      const path = directory + "/element.json";
      const frame = elementFrame(object);
      const source = { path: directory + "/rendered.png", ...frame };
      const contributions = object.seamWrap
        ? { front: directory + "/front.png", back: directory + "/back.png" }
        : null;
      if (!same(await readJson(files, path), { side, layerIndex, object, source, contributions }))
        corrupt();
      expected.add(path);
      await inspectPng(source.path, frame.width, frame.height);
      if (contributions)
        for (const p of Object.values(contributions))
          await inspectPng(p, surfaces.width, surfaces.height);
    }
  }
  if (expected.size !== files.size) corrupt();
  signal?.throwIfAborted();
  return { name, content };
}
