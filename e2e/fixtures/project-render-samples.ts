import { fixtureStudioCatalog as catalog } from "../../src/modules/design-studio/catalog/fixtures";
import { EditorController } from "../../src/modules/design-studio/editor/controller";
import { migrateProject } from "../../src/modules/design-studio/editor/migration";
import { createProject } from "../../src/modules/design-studio/state";
import { fontManifest, textFontReady } from "../../src/modules/design-studio/editor/text-fonts";
import { defaultTextSettings, textFields } from "../../src/modules/design-studio/editor/text-model";
import { captureProject } from "../../src/modules/design-studio/projects/project-types";
import {
  renderProjectFiles,
  renderThumbnails,
} from "../../src/modules/design-studio/projects/project-render";
import type { TextObject } from "../../src/modules/design-studio/editor/document";

const instant = "2026-01-01T00:00:00.000Z";
export async function renderFixture(encodedFlag: string) {
  let n = 0;
  const controller = new EditorController(
    migrateProject(createProject(catalog.revision, "onyx-hoodie", "hoodie-black"), catalog, {
      id: "export",
      now: instant,
    }),
    catalog,
    () => instant,
    () => "sample-" + ++n,
  );
  const original = new Blob([Uint8Array.from(atob(encodedFlag), (c) => c.charCodeAt(0))], {
    type: "image/png",
  });
  // Independent untransformed browser draw measures only PNG premultiplication/encoding.
  const image = document.createElement("canvas");
  image.width = 160;
  image.height = 80;
  const bitmap = await createImageBitmap(original);
  image.getContext("2d")!.drawImage(bitmap, 0, 0, 160, 80);
  bitmap.close();
  const reference = await new Promise<Blob>((r) => image.toBlob((b) => r(b!)));
  const { asset } = await controller.uploads.importFile(
    new File([original], "flags.png", { type: "image/png" }),
    new AbortController().signal,
  );
  const flag = controller.addUpload("back", asset.record.id);
  controller.transforms("back", {
    [flag.id]: {
      ...flag.transform,
      centerX: 587,
      centerY: 650,
      width: 160,
      height: 80,
      flipX: true,
    },
  });
  controller.setSeamWrap(true);
  const lower = controller.addShape("front", "rectangle", { ink: "#ff0000" });
  controller.transforms("front", {
    [lower.id]: { ...lower.transform, centerX: 887, centerY: 480, width: 140, height: 90 },
  });
  controller.setOpacity(0.5);
  const upper = controller.addShape("front", "rectangle", { ink: "#00ff00" });
  controller.transforms("front", {
    [upper.id]: { ...lower.transform, centerX: 887, centerY: 480, width: 80, height: 60 },
  });
  controller.setOpacity(0.5);
  const hidden = controller.addShape("front", "rectangle", { ink: "#ff00ff" });
  controller.transforms("front", {
    [hidden.id]: {
      ...hidden.transform,
      centerX: -200,
      centerY: 100,
      width: 73,
      height: 37,
      rotationDeg: 28,
    },
  });
  controller.flag(hidden.id, "visible");
  const opening = controller.addShape("front", "circle", { ink: "#ffff00" });
  controller.transforms("front", {
    [opening.id]: { ...opening.transform, centerX: 887, centerY: 100, width: 60, height: 60 },
  });
  const captured = captureProject(controller, new Map());
  const doc = captured.project.sides.back;
  const text = {
    ...defaultTextSettings("ar"),
    text: "حِبر / Ink",
    fontSize: 60,
    layoutWidth: 350,
    stroke: { color: "#ff2525", width: 2 },
    shadow: { color: "#00ff00", opacity: 1, offsetX: 8, offsetY: 12, blur: 2 },
  };
  const font = fontManifest(text.fontId);
  const object: TextObject = {
    id: "cold-text",
    kind: "text",
    ...textFields(text),
    visible: true,
    locked: true,
    opacity: 0.75,
    transform: {
      ...upper.transform,
      centerX: 887,
      centerY: 420,
      width: 350,
      height: 105,
      rotationDeg: 18,
    },
  };
  captured.project = {
    ...captured.project,
    fonts: { [font.record.id]: font.record },
    assets: { ...font.assets, ...captured.project.assets },
    sides: {
      ...captured.project.sides,
      back: {
        ...doc,
        layerOrder: [...doc.layerOrder, object.id],
        objectsById: { ...doc.objectsById, [object.id]: object },
      },
    },
  };
  const cold = !textFontReady(text.fontId, text.style, text.text);
  try {
    const start = performance.now();
    const files = await renderProjectFiles(captured);
    const nativeDone = performance.now();
    const thumbs = await renderThumbnails(captured);
    const timing = {
      nativeFilesMs: nativeDone - start,
      thumbnailsMs: performance.now() - nativeDone,
    };
    const paths = [
      "artwork/front.png",
      "artwork/back.png",
      "previews/front.png",
      "previews/back.png",
      "previews/thumbnail.png",
    ];
    const elements = [...files.keys()].filter((k) => k.endsWith("element.json"));
    const metadata = await Promise.all(
      elements.map(async (key) => JSON.parse(await files.get(key)!.text())),
    );
    for (const element of metadata) {
      files.set("sample-" + element.object.id + ".png", files.get(element.source.path)!);
      paths.push("sample-" + element.object.id + ".png");
      if (element.contributions)
        for (const side of ["front", "back"] as const) {
          files.set("wrap-" + side + ".png", files.get(element.contributions[side])!);
          paths.push("wrap-" + side + ".png");
        }
    }
    files.set("reference.png", reference);
    paths.push("reference.png");
    const encoded: Record<string, string> = {};
    for (const path of paths) {
      const reader = new FileReader();
      encoded[path] = await new Promise<string>((resolve, reject) => {
        reader.onerror = reject;
        reader.onload = () => resolve(String(reader.result).split(",")[1]!);
        reader.readAsDataURL(files.get(path)!);
      });
    }
    const stop = new AbortController();
    let cancelled = false;
    try {
      await renderProjectFiles(captured, () => stop.abort(), stop.signal);
    } catch (err) {
      cancelled = err instanceof DOMException && err.name === "AbortError";
    }
    return {
      encoded,
      metadata,
      cold,
      timing,
      cancelled,
      thumbnails: [thumbs.front.type, thumbs.back.type],
    };
  } finally {
    controller.uploads.dispose();
  }
}
