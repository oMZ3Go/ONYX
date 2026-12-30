import type { LiveViewer } from "../../../../vendor/onyx-v8/onyx";
import type { EditorController, EditorState } from "../editor/controller";
import { hoodieSwatch } from "../components/garment-presentation";
import { captureProject } from "../projects/project-types";
import { activeResources } from "../projects/active-resources";
import { ProjectPaint, registeredWidth, registeredHeight } from "../projects/project-paint";
import type { Side } from "../types";

const hashes = {
  front: "863cb824a130a2a2d79a1cc2118053f04fdfe91c98dc2c93f2cc19ef47ae3b1d",
  back: "c2481600eb59004773a06883195d26194a612648bdb897f4ac17f63093529346",
};
const templates = new Map<Side, string>();
async function template(side: Side, signal: AbortSignal) {
  let value = templates.get(side);
  if (!value) {
    const response = await fetch(
      "/onyx/v8/ONYX-Hoodie-" + (side === "front" ? "Front" : "Back") + ".svg",
      { signal, redirect: "error", mode: "same-origin" },
    );
    if (!response.ok) throw Error("template");
    const bytes = await response.arrayBuffer();
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (v) =>
      v.toString(16).padStart(2, "0"),
    ).join("");
    if (digest !== hashes[side]) throw Error("template");
    value = new TextDecoder().decode(bytes);
    templates.set(side, value);
  }
  return new DOMParser().parseFromString(value, "image/svg+xml");
}

// Mirror the surface's temporary state without mutating history, camera or selection.
export function visualProject(state: EditorState) {
  const { project, activeSide, transient, transientText, vectorPreview, textAppearance } = state;
  const ids = new Set([...Object.keys(transient), ...Object.keys(transientText)]);
  if (vectorPreview) ids.add(vectorPreview.id);
  if (textAppearance) ids.add(textAppearance.id);
  if (!ids.size) return project;
  const side = project.sides[activeSide],
    objectsById = { ...side.objectsById };
  for (const id of ids) {
    const base = objectsById[id];
    if (!base) continue;
    const item = vectorPreview?.id === id ? vectorPreview : (transientText[id] ?? base);
    const transform = transient[id] ?? base.transform;
    if (item.kind === "text" && textAppearance?.id === id) {
      const a = textAppearance,
        t = item.typography;
      objectsById[id] = {
        ...item,
        transform,
        fill: a.fill ?? item.fill,
        ...(t && {
          typography: {
            ...t,
            stroke: t.stroke && a.strokeInk ? { ...t.stroke, color: a.strokeInk } : t.stroke,
            shadow: t.shadow && a.shadowInk ? { ...t.shadow, color: a.shadowInk } : t.shadow,
          },
        }),
      };
    } else objectsById[id] = { ...item, transform };
  }
  return { ...project, sides: { ...project.sides, [activeSide]: { ...side, objectsById } } };
}
const sides = ["front", "back"] as const;
function sameVisual(a: EditorState, b: EditorState) {
  return (
    a.project === b.project &&
    a.transient === b.transient &&
    a.transientText === b.transientText &&
    a.vectorPreview === b.vectorPreview &&
    a.textAppearance === b.textAppearance
  );
}
function buffer(width: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = width / 2;
  return canvas.getContext("2d")!;
}
async function fabric(side: Side, fill: string, width: number, signal: AbortSignal) {
  const doc = await template(side, signal);
  signal.throwIfAborted();
  doc.documentElement.setAttribute("fill", fill);
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(doc)], { type: "image/svg+xml" }),
  );
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    signal.throwIfAborted();
    const ctx = buffer(width);
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, width, width / 2);
    ctx.drawImage(image, 0, 0, width, width / 2);
    return ctx.canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// One visible subscription, one painter and one replaceable pending revision.
// Stage both dirty halves before touching Fold's live CanvasTexture.
export function followDesign(
  el: HTMLElement,
  controller: EditorController,
  view: LiveViewer,
  lite: boolean,
  onChange: () => void,
) {
  const lifetime = new AbortController(),
    { signal } = lifetime;
  const width = lite ? 512 : 1024;
  const layers = { front: buffer(width), back: buffer(width) };
  const base: Partial<Record<Side, { fill: string; canvas: HTMLCanvasElement }>> = {};
  let previous: ReturnType<typeof visualProject> | undefined, painter: ProjectPaint | undefined;
  let latest = controller.getSnapshot(),
    version = 0,
    frame = 0,
    revealFrame = 0,
    sweepFrame = 0,
    sweepStart = 0,
    running = false;
  const count = (key: string) => {
    el.dataset[key] = String(1 + Number(el.dataset[key] || 0));
  };
  const staged = document.createElement("canvas");
  const valid = (id: number) => !signal.aborted && !document.hidden && version === id;
  function schedule() {
    if (running || frame || signal.aborted || document.hidden) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      running = true;
      const id = version;
      void paint(id, latest)
        .catch(() => {
          if (valid(id)) {
            el.dataset.revision = "unavailable";
            count("failures");
          }
        })
        .finally(() => {
          running = false;
          if (id !== version) schedule();
        });
    });
  }
  async function paint(id: number, state: EditorState) {
    if (!valid(id)) return;
    const project = visualProject(state),
      { garment } = project,
      fill = hoodieSwatch(garment.color ?? "black", garment);
    const fresh =
      !previous ||
      previous.id !== project.id ||
      previous.garment.registration !== garment.registration ||
      previous.garment.material !== garment.material ||
      base.front?.fill !== fill ||
      base.back?.fill !== fill;
    const dirty = new Set<Side>();
    for (const side of sides) {
      const doc = project.sides[side],
        old = previous?.sides[side];
      if (
        fresh ||
        !old ||
        (old !== doc &&
          (doc.layerOrder.length !== old.layerOrder.length ||
            doc.layerOrder.some(
              (id, i) => old.layerOrder[i] !== id || old.objectsById[id] !== doc.objectsById[id],
            )))
      ) {
        dirty.add(side);
        if (
          old &&
          [old, doc].some((face) => Object.values(face.objectsById).some((o) => o.seamWrap))
        )
          dirty.add(side === "front" ? "back" : "front");
      }
    }
    const content = captureProject(controller, activeResources(), project);
    if (!painter) painter = new ProjectPaint(content, signal);
    else painter.update(content);
    count("prepares");
    for (const side of dirty) {
      if (base[side]?.fill !== fill)
        base[side] = { fill, canvas: await fabric(side, fill, width, signal) };
      if (!valid(id)) return;
      const ctx = layers[side];
      ctx.reset();
      ctx.scale(width / registeredWidth, width / 2 / registeredHeight);
      await painter.side(ctx, side);
      if (!valid(id)) return;
    }
    if (!valid(id)) return;
    const binding = view.design as LiveViewer["design"] & { texture: { needsUpdate: boolean } };
    const { canvas } = binding,
      size = canvas.width,
      atlas = canvas.getContext("2d", { alpha: false })!;
    const info = (view.renderer as { info: { render: { frame: number } } }).info;
    const animate =
      previous &&
      el.dataset.ready === "true" &&
      previous.id === project.id &&
      (sweepStart > 0 ||
        (previous.revision !== project.revision &&
          (previous.garment.color !== project.garment.color ||
            sides.some((side) =>
              project.sides[side].layerOrder.some(
                (key) =>
                  !previous!.sides.front.objectsById[key] && !previous!.sides.back.objectsById[key],
              ),
            )))) &&
      !Object.keys(state.transient).length &&
      !state.textAppearance &&
      !state.vectorPreview &&
      !view.motion.paused &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches;
    cancelAnimationFrame(sweepFrame);
    cancelAnimationFrame(revealFrame);
    previous = project;
    if (staged.width !== size || staged.height !== size) {
      staged.width = size;
      staged.height = size;
    }
    const next = staged.getContext("2d", { alpha: false })!;
    for (const side of dirty) {
      const y = side === "front" ? 0 : size / 2;
      next.drawImage(base[side]!.canvas, 0, y, size, size / 2);
      next.drawImage(layers[side].canvas, 0, y, size, size / 2);
      count(side + "Updates");
    }
    function render(progress: number) {
      if (!valid(id)) return;
      const before = info.render.frame;
      atlas.save();
      if (progress < 1) {
        // Front and back occupy separate halves of the same Fold atlas.
        // A curved edge descends from the shoulders on both halves.
        const h = size / 2,
          edge = h * (1.38 * progress - 0.19);
        atlas.beginPath();
        for (const y of [0, h]) {
          atlas.moveTo(0, y);
          for (let x = 0; x <= 32; x++) {
            const t = x / 32,
              offset = h * (0.24 * (t - 0.5) + 0.038 * Math.sin(10 * t + progress * 4));
            atlas.lineTo(t * size, y + Math.max(0, Math.min(h, edge + offset)));
          }
          atlas.lineTo(size, y);
          atlas.closePath();
        }
        atlas.clip();
      }
      atlas.drawImage(staged, 0, 0);
      atlas.restore();
      atlas.fillStyle = "#fff";
      atlas.fillRect(0, 0, size / 16, size / 16);
      binding.texture.needsUpdate = true;
      view.render();
      if (progress < 1) return;
      count("uploads");
      delete el.dataset.sweeping;
      sweepStart = 0;
      function reveal() {
        if (!valid(id)) return;
        if (info.render.frame === before) {
          revealFrame = requestAnimationFrame(reveal);
          return;
        }
        el.dataset.revision = String(project.revision);
        el.dataset.epoch = String(id);
        el.dataset.color = garment.color ?? "black";
        el.dataset.ready = "true";
      }
      revealFrame = requestAnimationFrame(reveal);
    }
    if (!animate) {
      render(1);
      return;
    }
    if (!sweepStart) {
      sweepStart = performance.now();
      count("sweeps");
      onChange();
    }
    el.dataset.sweeping = "true";
    const tick = (now: number) => {
      if (!valid(id)) return;
      const p = view.motion.paused ? 1 : Math.max(0, Math.min(1, (now - sweepStart) / 630));
      render(p * p * (3 - 2 * p));
      if (p < 1) sweepFrame = requestAnimationFrame(tick);
    };
    sweepFrame = requestAnimationFrame(tick);
  }
  let settle = 0;
  const release = controller.subscribe(() => {
    const next = controller.getSnapshot();
    if (sameVisual(latest, next)) return;
    const dye = latest.project.garment.color !== next.project.garment.color;
    latest = next;
    el.dataset.requested = String(++version);
    clearTimeout(settle);
    if (dye) settle = window.setTimeout(schedule, 90);
    else schedule();
  });
  el.dataset.requested = String(version);
  schedule();
  return () => {
    release();
    clearTimeout(settle);
    lifetime.abort();
    cancelAnimationFrame(sweepFrame);
    delete el.dataset.sweeping;
    staged.width = 0;
    cancelAnimationFrame(frame);
    cancelAnimationFrame(revealFrame);
    painter?.dispose();
    for (const side of sides) {
      layers[side].canvas.width = 0;
      const face = base[side];
      if (face) face.canvas.width = 0;
    }
  };
}
