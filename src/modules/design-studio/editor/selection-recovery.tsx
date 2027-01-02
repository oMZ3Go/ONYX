import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEventHandler,
} from "react";
import { StudioIcon } from "../components/studio-icon";
import type { DesignObject } from "./document";
import type { Editor } from "./use-editor";
import type { Side } from "../types";
import { decodeOriginal } from "./decoded-image";
import { fullyClippedFrame, hitOutline } from "./decoration-surface";
import { garmentPartClip } from "./vector-hoodie";
import { drawEditedImage } from "./image-render";
import { rasterLayer } from "./raster-source";
import { objectCorners } from "./seam-mapping";

// Never re-read pixels on a transient transform or camera move. Probe only the
// committed intersection in registered preview coordinates, in bounded tiles.
const exposedCoverage = new WeakMap<DesignObject, boolean>();
const restingCoverage = new WeakMap<DesignObject, boolean>();
function hasPixels(
  object: DesignObject,
  image: HTMLImageElement,
  draft: NonNullable<ReturnType<typeof rasterLayer>>["draft"],
  path: Path2D,
) {
  const t = object.transform;
  const corners = objectCorners(t),
    xs = corners.map((p) => p.x),
    ys = corners.map((p) => p.y);
  const left = Math.max(0, Math.floor(Math.min(...xs))),
    top = Math.max(0, Math.floor(Math.min(...ys)));
  const right = Math.min(1774, Math.ceil(Math.max(...xs))),
    bottom = Math.min(887, Math.ceil(Math.max(...ys)));
  if (right <= left || bottom <= top) return false;
  const canvas = document.createElement("canvas");
  canvas.width = Math.min(384, right - left);
  canvas.height = Math.min(384, bottom - top);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return true;
  try {
    for (let y = top; y < bottom; y += canvas.height)
      for (let x = left; x < right; x += canvas.width) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.save();
        ctx.translate(-x, -y);
        ctx.clip(path, "evenodd");
        ctx.translate(t.centerX, t.centerY);
        ctx.rotate((t.rotationDeg * Math.PI) / 180);
        ctx.scale(t.flipX ? -1 : 1, t.flipY ? -1 : 1);
        ctx.translate(-t.width / 2, -t.height / 2);
        drawEditedImage(ctx, image, draft, t.width, t.height);
        ctx.restore();
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let i = 3; i < data.length; i += 4) if (data[i]) return true;
      }
    return false;
  } finally {
    canvas.width = canvas.height = 0;
  }
}
export function useHiddenLayers(
  editor: Editor,
  side: Side,
  vector: boolean,
  clip: boolean,
  exposed = false,
) {
  const unfolded = exposed && editor.state.hoodView === "unfold";
  const coverage = exposed ? exposedCoverage : restingCoverage;
  const doc = editor.state.project.sides[side];
  const rasterFor = useEffectEvent((object: DesignObject) => rasterLayer(editor, object));
  const [hidden, setHidden] = useState<ReadonlySet<DesignObject>>(() => new Set());
  useEffect(() => {
    let active = true;
    const missing = new Set<DesignObject>();
    const check = async (object: DesignObject) => {
      if (!object.visible || object.locked) return;
      if (!object.opacity) {
        missing.add(object);
        return;
      }
      if (!clip && !object.garmentPart) return;
      if (
        unfolded &&
        !object.garmentPart &&
        !fullyClippedFrame(side, object.transform, vector, "hood")
      )
        return;
      if (fullyClippedFrame(side, object.transform, vector, object.garmentPart, exposed)) {
        missing.add(object);
        return;
      }
      const raster = rasterFor(object);
      if (!raster) return;
      let visible = coverage.get(object);
      if (visible === undefined) {
        try {
          const img = await decodeOriginal(raster.source.src);
          if (!active) return;
          visible = hasPixels(
            object,
            img,
            raster.draft,
            vector
              ? garmentPartClip(side, object.garmentPart, exposed)
              : new Path2D(hitOutline(side)),
          );
          coverage.set(object, visible);
        } catch {
          visible = false;
        }
      }
      if (!visible) missing.add(object);
    };
    void Promise.all(Object.values(doc.objectsById).map(check)).then(() => {
      if (active)
        setHidden((prev) =>
          prev.size === missing.size && [...prev].every((o) => missing.has(o)) ? prev : missing,
        );
    });
    return () => {
      active = false;
    };
  }, [doc, side, vector, clip, exposed, coverage, unfolded]);
  return hidden;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
type GripProps = {
  originX?: number;
  originY?: number;
  x: number;
  y: number;
  zoom: number;
  clipped: boolean;
  label: string;
  onStart: PointerEventHandler<HTMLButtonElement>;
  onRecover: () => void;
};
/** This button is a sibling of the masked plane. Its position is projected back
 * from the exposed stage into local CSS units. Pointer capture stays on the
 * surface so moving the button never changes the origin of a drag. */
export function MoveGrip({
  x,
  y,
  zoom,
  originX,
  originY,
  clipped,
  label,
  onStart,
  onRecover,
}: GripProps) {
  const grip = useRef<HTMLButtonElement>(null);
  const bounds = useRef<{ view: DOMRect; frame: DOMRect; obstacles: DOMRect[] } | null>(null);
  const place = useEffectEvent(() => {
    const button = grip.current;
    if (!button || !bounds.current) return;
    const { view, frame, obstacles } = bounds.current;
    const k = zoom / 100,
      pad = matchMedia("(pointer:coarse)").matches ? 24 : 19;
    const cx = frame.left + x * k,
      cy = frame.top + y * k;
    const left = Math.max(0, view.left) + pad,
      right = Math.min(innerWidth, view.right) - pad;
    const top = Math.max(0, view.top) + pad,
      bottom = Math.min(innerHeight, view.bottom) - pad;
    const px = clamp(cx, left, right),
      py = clamp(cy, top, bottom);

    const inside = (a: number, b: number, r: DOMRect) =>
      a > r.left - pad && a < r.right + pad && b > r.top - pad && b < r.bottom + pad;
    const choices = [{ a: px, b: py }];
    for (const r of obstacles)
      if (inside(px, py, r))
        choices.push(
          { a: r.left - pad, b: py },
          { a: r.right + pad, b: py },
          { a: px, b: r.top - pad },
          { a: px, b: r.bottom + pad },
        );
    const cost = ({ a, b }: (typeof choices)[number]) => Math.hypot(a - cx, b - cy);
    const { a, b } =
      choices
        .filter(
          ({ a, b }) =>
            a >= left &&
            a <= right &&
            b >= top &&
            b <= bottom &&
            !obstacles.some((r) => inside(a, b, r)),
        )
        .sort((a, b) => cost(a) - cost(b))[0] ?? choices[0]!;
    const edge = Math.hypot(a - cx, b - cy) > 1;
    button.hidden = !clipped && !edge;
    button.classList.toggle("ds-selection-recovery", !button.hidden);
    button.dataset.edge = String(edge);
    button.dataset.compact = String(frame.width < 340 && !edge);
    button.style.left = (a - frame.left) / k + "px";
    button.style.top = (b - frame.top) / k + "px";
    button.style.setProperty("--bearing", Math.atan2(cy - b, cx - a) + Math.PI / 2 + "rad");
    button.style.setProperty("--ds-handle-unit", 1 / k + "px");
  });
  const measure = useEffectEvent(() => {
    const host = grip.current?.parentElement;
    if (!host) return;
    const stage = host.closest(".ds-stage") ?? host;
    const root = stage.closest(".ds-page") ?? stage;
    const obstacles = Array.from(
      root.querySelectorAll(
        ".ds-context-toolbar,.ds-mobile-sheet[open],.ds-canvas-controls,.ds-editing-rail,.ds-desktop-stack,.ds-workspace-actions",
      ),
    )
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width && r.height);
    bounds.current = {
      view: stage.getBoundingClientRect(),
      frame: host.getBoundingClientRect(),
      obstacles,
    };
    place();
  });
  // Reuse measured geometry while dragging. The viewport and camera are
  // independent of the temporary artwork transform.
  useLayoutEffect(() => {
    measure();
  }, [zoom, originX, originY, clipped]);
  useLayoutEffect(() => {
    place();
  }, [x, y]);
  useLayoutEffect(() => {
    const host = grip.current!.parentElement!;
    const root = host.closest(".ds-page") ?? host;
    const refresh = () => measure();
    const observer = new ResizeObserver(refresh);
    observer.observe(host);
    root
      .querySelectorAll(
        ".ds-stage,.ds-context-toolbar,.ds-mobile-sheet,.ds-canvas-controls,.ds-workspace-actions",
      )
      .forEach((el) => observer.observe(el));
    root.addEventListener("transitionend", refresh);
    window.addEventListener("resize", refresh);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", refresh);
      root.removeEventListener("transitionend", refresh);
    };
  }, []);
  return (
    <button
      ref={grip}
      type="button"
      className="ds-move-grip"
      data-tooltip={label}
      aria-label={label}
      onPointerDown={onStart}
      onClick={(e) => {
        if (e.detail === 0) onRecover();
      }}
    >
      <StudioIcon name="move" />
      <StudioIcon name="bearing" />
    </button>
  );
}
