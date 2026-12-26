import { afterEach, describe, expect, it, vi } from "vitest";
import { fixtureStudioCatalog as catalog } from "../catalog/fixtures";
import { EditorController } from "../editor/controller";
import { currentWrapMapping, type DesignObject } from "../editor/document";
import { originalDraft } from "../editor/image-model";
import { createEditorProject } from "../editor/migration";
import { ProjectPaint, registeredWidth } from "../projects/project-paint";
import { captureProject, type ProjectContent } from "../projects/project-types";
import { validateReview } from "./validation";

const project = createEditorProject(catalog, "onyx-hoodie", "hoodie-black", {
  id: "review",
  now: "2026-12-01T12:00:00.000Z",
});
const controller = new EditorController(project, catalog);
const shape = controller.addShape("front", "rectangle");
const pixels = { width: 1, height: 1 };
const sha256 = "a".repeat(64),
  assetId = "local-" + sha256;
const blob = new Blob(["bytes"], { type: "image/png" });
const upload = {
  id: "upload",
  kind: "image",
  assetId,
  transform: shape.transform,
  name: "Original",
  opacity: 1,
  visible: true,
  locked: false,
  ...originalDraft(pixels),
} as const;

function content(...layers: DesignObject[]): ProjectContent {
  return {
    project: {
      ...project,
      sides: {
        ...project.sides,
        front: {
          space: project.sides.front.space,
          layerOrder: layers.map((layer) => layer.id),
          objectsById: Object.fromEntries(layers.map((layer) => [layer.id, layer])),
        },
      },
      assets: {
        [assetId]: {
          id: assetId,
          sha256,
          byteLength: blob.size,
          pixels,
          mime: "image/png",
          source: { kind: "local" },
        },
      },
    },
    originals: new Map([[assetId, { name: "upload.png", blob }]]),
    resources: new Map(),
  };
}
const run = (input: ProjectContent) => validateReview(input, catalog, new AbortController().signal);
function canvasStub() {
  const ctx = {
    save: vi.fn(),
    clip: vi.fn(),
    clearRect: vi.fn(),
    getImageData: vi.fn<
      (x: number, y: number, width: number, height: number) => { data: number[] }
    >(() => ({
      data: [255, 255, 255, 0],
    })),
  };
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  vi.stubGlobal("document", { createElement: () => canvas });
  vi.stubGlobal("Path2D", class {});
  return { canvas, ctx };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("review preflight", () => {
  it("reports missing or undecodable originals without reporting them as clipped", async () => {
    const expected = [{ level: "error", code: "asset", id: "upload", side: "front" }];
    expect(await run({ ...content(upload), originals: new Map() })).toEqual(expected);
    canvasStub();
    const decode = vi.fn().mockRejectedValue(new Error("corrupt upload"));
    vi.stubGlobal("createImageBitmap", decode);
    expect(await run(content(upload))).toEqual(expected);
    expect(decode).toHaveBeenCalledWith(blob, { imageOrientation: "from-image" });
  });
  it("checks both files for visible edits and excludes hidden masters from the proof", async () => {
    const hash = "b".repeat(64),
      key = "master-" + hash;
    const image = { ...upload, assetId: key, sourceAssetId: assetId };
    const asset = content(upload).project.assets[assetId]!;
    const record = { ...asset, id: key, sha256: hash };
    function edited(visible: boolean): ProjectContent {
      const current = content({ ...image, visible });
      return {
        ...current,
        project: { ...current.project, assets: { ...current.project.assets, [key]: record } },
        originals: new Map(current.originals).set(key, { name: "master.png", blob, listed: false }),
      };
    }
    const { ctx } = canvasStub();
    ctx.getImageData.mockReturnValue({ data: [1, 2, 3, 255] });
    const draw = vi.spyOn(ProjectPaint.prototype, "side").mockResolvedValue();
    const input = edited(true);
    expect(await run(input)).toEqual([]);
    expect(await run(edited(false))).toEqual([]);
    for (const id of [key, assetId]) {
      const originals = new Map(input.originals);
      originals.delete(id);
      expect(await run({ ...input, originals })).toEqual([
        { level: "error", code: "asset", id: "upload", side: "front" },
      ]);
    }
    expect(draw).toHaveBeenCalledOnce();
  });
  it("identifies unresolved fonts, invalid parts and unsupported or degenerate masks before rendering", async () => {
    const layers = [
      { ...shape, kind: "text", id: "title", fontId: "missing" },
      {
        ...shape,
        id: "wrong-side",
        garmentPart: "pocket",
        seamWrap: { mapping: currentWrapMapping, sourceSide: "front" },
      },
      { ...upload, id: "unknown", imageEdit: { ...upload.imageEdit, mask: { type: "url" } } },
      {
        ...upload,
        id: "empty",
        imageEdit: { ...upload.imageEdit, mask: { type: "custom", points: [] } },
      },
    ] as unknown as DesignObject[];
    expect(await run(content(...layers))).toEqual(
      ["font", "part", "mask", "mask"].map((code, index) => ({
        level: "error",
        code,
        side: "front",
        id: layers[index]!.id,
      })),
    );
  });
  it("rejects duplicate layer references and unregistered garments", async () => {
    expect(await run(content(shape, shape))).toEqual([{ level: "error", code: "reference" }]);
    const input = content(shape);
    expect(
      await run({ ...input, project: { ...input.project, catalogRevision: "unknown" } }),
    ).toEqual([{ level: "error", code: "reference" }]);
  });
  it("checks the catalog identity of the placed artwork before decoding it", async () => {
    const c = new EditorController(project, catalog);
    const layer = c.add("back", "crown", "hood");
    const input = captureProject(c, new Map());
    const { ctx } = canvasStub();
    ctx.getImageData.mockReturnValue({ data: [0, 0, 0, 255] });
    const draw = vi.spyOn(ProjectPaint.prototype, "side").mockResolvedValue();
    expect(await run(input)).toEqual([]);
    const [key, asset] = Object.entries(input.project.assets)[0]!;
    expect(
      await run({
        ...input,
        project: { ...input.project, assets: { [key]: { ...asset, sha256 } } },
      }),
    ).toEqual([{ level: "error", code: "reference", side: "back", id: layer.id }]);
    expect(draw).toHaveBeenCalledOnce();
  });
  it("excludes intentionally hidden layers and unused originals", async () => {
    expect(
      await run({
        ...content({ ...upload, visible: false }, { ...upload, id: "invisible", opacity: 0 }),
        originals: new Map(),
      }),
    ).toEqual([]);
  });
  it("checks isolated final alpha in bounded strips and warns only for completely clipped paint", async () => {
    const { ctx, canvas } = canvasStub();
    const input = content(shape, { ...shape, id: "clipped", garmentPart: "hood" });
    const renderer = new ProjectPaint(input);
    const draw = vi.spyOn(renderer, "side").mockResolvedValue();
    const dispose = vi.spyOn(renderer, "dispose");
    ctx.getImageData.mockReturnValueOnce({ data: [0, 0, 0, 1] });
    expect(await validateReview(input, catalog, new AbortController().signal, renderer)).toEqual([
      { level: "warning", code: "clipped", side: "front", id: "clipped" },
    ]);
    expect(draw.mock.calls.map(([, side, id]) => [side, id])).toEqual([
      ["front", shape.id],
      ["front", "clipped"],
    ]);
    expect(ctx.getImageData.mock.calls.every(([, , w, h]) => w <= registeredWidth && h <= 32)).toBe(
      true,
    );
    expect(canvas.width).toBe(0);
    expect(dispose).not.toHaveBeenCalled();
  });
  it("accepts paint that survives only on the linked side", async () => {
    const { ctx } = canvasStub();
    const draw = vi.spyOn(ProjectPaint.prototype, "side").mockImplementation(async (_ctx, side) => {
      if (side === "back") ctx.getImageData.mockReturnValueOnce({ data: [0, 0, 0, 1] });
    });
    expect(
      await run(
        content({ ...shape, seamWrap: { mapping: currentWrapMapping, sourceSide: "front" } }),
      ),
    ).toEqual([]);
    expect(draw.mock.calls.map(([, side]) => side)).toEqual(["front", "back"]);
  });
  it("propagates cancellation and releases owned resources", async () => {
    const { canvas } = canvasStub();
    const abort = new AbortController();
    const dispose = vi.spyOn(ProjectPaint.prototype, "dispose");
    vi.spyOn(ProjectPaint.prototype, "side").mockImplementation(async () => abort.abort());
    await expect(validateReview(content(shape), catalog, abort.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(dispose).toHaveBeenCalledOnce();
    expect(canvas.height).toBe(0);
  });
});
