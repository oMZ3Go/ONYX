import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { fixtureStudioCatalog as catalog } from "../catalog/fixtures";
import { archiveLimits, elementDirectory } from "./project-paths";
import { readStoredZip, writeStoredZip } from "./ox-zip";
import { importOx } from "./project-archive";
import { renderProjectFiles } from "./project-render";
import { sha256 } from "./project-resources";

describe("bounded ZIP32 STORE container", () => {
  const sample = new Map([["design.json", new Blob(['{"hello":"studio"}'])]]);
  it("round-trips members, rejects corruption, truncation and trailing data", async () => {
    const archive = await writeStoredZip(sample);
    expect(await (await readStoredZip(archive)).get("design.json")!.text()).toBe(
      '{"hello":"studio"}',
    );
    const data = new Uint8Array(await archive.arrayBuffer());
    data[30 + "design.json".length] = data[30 + "design.json".length]! ^ 1;
    for (const bad of [new Blob([data]), archive.slice(0, -1), new Blob([archive, "x"])])
      await expect(readStoredZip(bad)).rejects.toThrow();
  });
  it("rejects ambiguous names, component collisions and unsupported ZIP features", async () => {
    for (const path of [
      "a/../b",
      "a\\b",
      "a//b",
      "a.",
      "CON.txt",
      "Example",
      "example/subfile",
      "K",
    ]) {
      const files = new Map([
        ["example", new Blob()],
        [path, new Blob()],
      ]);
      await expect(writeStoredZip(files)).rejects.toThrow();
    }
    const base = new Uint8Array(await (await writeStoredZip(sample)).arrayBuffer());
    const end = new DataView(base.buffer, base.length - 22);
    const central = end.getUint32(16, true);
    for (const field of [8, 10, 20, 30, 32, 34, 38, 42]) {
      const changed = base.slice();
      changed[central + field] = changed[central + field]! ^ 1;
      await expect(readStoredZip(new Blob([changed]))).rejects.toThrow();
    }
  });
  it("enforces counts, byte ceilings and cancellation", async () => {
    const many = new Map(
      Array.from({ length: archiveLimits.entries + 1 }, (_, i) => [String(i), new Blob()]),
    );
    await expect(writeStoredZip(many)).rejects.toMatchObject({ code: "budget" });
    const slab = new Blob([new Uint8Array(1024 * 1024)]);
    const large = new Blob(Array(193).fill(slab));
    await expect(readStoredZip(large)).rejects.toMatchObject({ code: "budget" });
    const signal = AbortSignal.abort();
    await expect(writeStoredZip(sample, signal)).rejects.toMatchObject({ name: "AbortError" });
    await expect(readStoredZip(await writeStoredZip(sample), signal)).rejects.toMatchObject({
      name: "AbortError",
    });
  });
  it("maps canonical element identifiers to distinct cross-platform directories", () => {
    const ids = ["A", "a", "con", "a.", "a:b", "A".repeat(256)];
    const paths = ids.map(elementDirectory);
    expect(new Set(paths.map((path) => path.toLowerCase())).size).toBe(ids.length);
    expect(paths.every((path) => path.split("/").every((part) => part.length < 128))).toBe(true);
  });
});

describe("portable ONYX project", () => {
  let archive: Blob;
  let members: Map<string, Blob>;
  beforeAll(async () => {
    const bytes = await readFile("docs/spikes/evidence/studio-projects/atelier-032.ox");
    archive = new Blob([new Uint8Array(bytes)]);
    members = await readStoredZip(archive);
  });
  it("validates the complete bilingual sample without network or an active editor", async () => {
    const { content, name } = await importOx(archive, catalog);
    expect(name).toBeTruthy();
    expect(content.project.sides.front.layerOrder.length).toBeGreaterThan(0);
    expect(content.project.sides.back.layerOrder.length).toBeGreaterThan(0);
    expect(content.originals.size).toBeGreaterThan(0);
    expect([...content.resources.keys()].some((path) => path.endsWith("-OFL.txt"))).toBe(true);
  });
  it("reports the archive budget before allocating canvases for a large editable design", async () => {
    const { content } = await importOx(archive, catalog);
    const back = content.project.sides.back;
    const original = Object.values(back.objectsById).find(
      (o) => o.kind === "artwork" && !o.seamWrap,
    )!;
    // An unwrapped copy adds only its isolated PNG and its metadata to this measured inventory.
    const count = Math.floor((archiveLimits.entries - members.size) / 2) + 1;
    const copies = Array.from({ length: count }, (_, index) => ({
      ...original,
      id: `copy-${index}`,
    }));
    const project = {
      ...content.project,
      sides: {
        ...content.project.sides,
        back: {
          ...back,
          objectsById: { ...back.objectsById, ...Object.fromEntries(copies.map((o) => [o.id, o])) },
          layerOrder: [...back.layerOrder, ...copies.map((o) => o.id)],
        },
      },
    };
    await expect(renderProjectFiles({ ...content, project })).rejects.toMatchObject({
      code: "budget",
    });
  });
  it("distinguishes unsupported format versions from corrupt inventories", async () => {
    const header = JSON.parse(await members.get("manifest.json")!.text());
    const files = new Map(members);
    files.set("manifest.json", new Blob([JSON.stringify({ ...header, version: 999 })]));
    await expect(importOx(await writeStoredZip(files), catalog)).rejects.toMatchObject({
      code: "version",
    });
    files.set("manifest.json", members.get("manifest.json")!);
    files.delete("artwork/back.png");
    await expect(importOx(await writeStoredZip(files), catalog)).rejects.toMatchObject({
      code: "corrupt",
    });
  });
  it("rejects a replaced embedded resource with self-consistent archive hashes", async () => {
    const files = new Map(members);
    const path = "garment/masks/hoodie-black-front.png";
    const data = new Uint8Array(await files.get(path)!.arrayBuffer());
    data[0] = data[0]! ^ 1;
    files.set(path, new Blob([data]));
    const hashes = JSON.parse(await files.get("integrity/checksums.json")!.text());
    hashes[path] = await sha256(data.buffer);
    files.set("integrity/checksums.json", new Blob([JSON.stringify(hashes)]));
    await expect(importOx(await writeStoredZip(files), catalog)).rejects.toThrow(
      "Resource integrity mismatch",
    );
  });
  it("cross-checks size and review quantity even with a recomputed manifest checksum", async () => {
    const files = new Map(members);
    const header = JSON.parse(await members.get("manifest.json")!.text());
    const forged = new Blob([
      JSON.stringify({
        ...header,
        garment: { ...header.garment, sizeId: "L" },
        review: { quantity: 2 },
      }),
    ]);
    files.set("manifest.json", forged);
    const hashes = JSON.parse(await files.get("integrity/checksums.json")!.text());
    hashes["manifest.json"] = await sha256(await forged.arrayBuffer());
    files.set("integrity/checksums.json", new Blob([JSON.stringify(hashes)]));
    await expect(importOx(await writeStoredZip(files), catalog)).rejects.toMatchObject({
      code: "corrupt",
    });
  });
});
