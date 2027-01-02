import { localWheel, wheelFactor } from "../wheel-zoom";
import type { GridTone } from "./backdrop";
import {
  useEffectEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import type { StudioCopy } from "../types";
import type { EditorController } from "../editor/controller";
import { sourceBox, type ImageDraft } from "../editor/image-model";
import { ProjectPaint, registeredWidth, registeredHeight } from "../projects/project-paint";
import { captureProject } from "../projects/project-types";
import { activeResources } from "../projects/active-resources";
import type { Point, Stroke } from "./mask";
import type { Raster } from "./png";
import { StudioIcon } from "../components/studio-icon";

export type Backdrop = "grid" | "light" | "dark" | "hoodie" | "mask";
function paintFrame(ctx: CanvasRenderingContext2D, frame: Raster, mask: boolean) {
  const img = new ImageData(frame.data, frame.width, frame.height);
  if (mask) {
    const data = frame.data.slice();
    for (let i = 0; i < data.length; i += 4) {
      data[i] = data[i + 1] = data[i + 2] = data[i + 3]!;
      data[i + 3] = 255;
    }
    ctx.putImageData(new ImageData(data, frame.width, frame.height), 0, 0);
  } else ctx.putImageData(img, 0, 0);
}
export type Tool = "pick" | "pan" | "erase" | "restore";
type Size = { width: number; height: number };
type Props = {
  t: StudioCopy["pixels"];
  frame?: Raster;
  mode: Backdrop;
  grid: GridTone;
  controller: EditorController;
  id: string;
  dimensions: Size;
  draft: ImageDraft;
  tool: Tool;
  diameter: number;
  softness: number;
  before: boolean;
  compare: (v: boolean) => void;
  native: (v: boolean) => void;
  pick: (p: Point) => void;
  stroke: (stroke: Stroke) => void;
  fail: () => void;
};
const center = { x: 0.5, y: 0.5 };
const limit = (n: number) => Math.max(0, Math.min(1, n));
export function PixelStage({
  t,
  frame,
  mode,
  grid,
  controller,
  id,
  dimensions,
  draft,
  tool,
  diameter,
  softness,
  before,
  compare,
  native,
  pick,
  stroke,
  fail,
}: Props) {
  const holder = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    lens = useRef<HTMLCanvasElement>(null);
  const [area, setArea] = useState({ width: 1, height: 1 });
  const [zoom, setZoom] = useState(1),
    [pan, setPan] = useState({ x: 0, y: 0 });
  const [cursor, setCursor] = useState<Point | null>(null);
  const gesture = useRef<{ pointer: number; start: Point; origin: Point; points: Point[] } | null>(
    null,
  );
  const touches = useRef(new Map<number, Point>());
  const pinch = useRef<{ distance: number; center: Point; zoom: number; origin: Point } | null>(
    null,
  );
  const queued = useRef(0);
  const latest = useRef<{ zoom: number; origin: Point } | null>(null);
  useEffect(() => () => cancelAnimationFrame(queued.current), []);
  function pair() {
    const [a, b] = Array.from(touches.current.values());
    if (!a || !b) return;
    const rect = holder.current!.getBoundingClientRect();
    return {
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      center: {
        x: (a.x + b.x - rect.width) / 2 - rect.left,
        y: (a.y + b.y - rect.height) / 2 - rect.top,
      },
    };
  }
  const hoodie = mode === "hoodie";
  const mask = mode === "mask" && !before;
  const w = hoodie ? registeredWidth : dimensions.width,
    h = hoodie ? registeredHeight : dimensions.height;
  const fit = Math.min(area.width / w, area.height / h);
  const width = w * fit * zoom,
    height = h * fit * zoom;
  const left = (area.width - width) / 2 + pan.x,
    top = (area.height - height) / 2 + pan.y;
  const box = sourceBox(draft, dimensions);
  const state = controller.getSnapshot();
  const placement = hoodie
    ? state.project.sides[state.activeSide].objectsById[id]?.transform
    : undefined;
  const tip =
    placement && tool !== "pick"
      ? {
          width: Math.max(3, (((diameter * width) / w) * placement.width) / box.width),
          height: Math.max(3, (((diameter * height) / h) * placement.height) / box.height),
          transform: "translate(-50%, -50%) rotate(" + placement.rotationDeg + "deg)",
        }
      : { width: tool === "pick" ? 14 : Math.max(3, (diameter * width) / w) };
  useLayoutEffect(() => {
    const el = holder.current!;
    const observer = new ResizeObserver(() =>
      setArea({ width: el.clientWidth, height: el.clientHeight }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!frame) return;
    const dest = canvas.current!;
    const job = new AbortController();
    const paint = async () => {
      if (!hoodie) {
        if (dest.width !== frame.width) dest.width = frame.width;
        if (dest.height !== frame.height) dest.height = frame.height;
        const ctx = dest.getContext("2d")!;
        paintFrame(ctx, frame, mask);
        return;
      }
      const source = document.createElement("canvas"),
        out = document.createElement("canvas");
      source.width = frame.width;
      source.height = frame.height;
      paintFrame(source.getContext("2d")!, frame, false);
      out.width = registeredWidth;
      out.height = registeredHeight;
      const project = captureProject(controller, activeResources());
      const painter = new ProjectPaint(project, job.signal, { id, canvas: source });
      try {
        const side = controller.getSnapshot().activeSide,
          ctx = out.getContext("2d")!;
        await painter.side(ctx, side);
        ctx.globalCompositeOperation = "destination-over";
        ctx.drawImage(await painter.garment(side, false), 0, 0);
        job.signal.throwIfAborted();
        dest.width = out.width;
        dest.height = out.height;
        dest.getContext("2d")!.drawImage(out, 0, 0);
      } finally {
        painter.dispose();
        source.width = source.height = out.width = out.height = 0;
      }
    };
    void paint().catch(() => {
      if (!job.signal.aborted) fail();
    });
    return () => job.abort();
  }, [frame, hoodie, mask, controller, id, fail]);

  function point(e: PointerEvent) {
    const b = canvas.current!.getBoundingClientRect();
    return { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height };
  }
  function map(p: Point) {
    if (!hoodie) return p;
    const { project, activeSide } = controller.getSnapshot();
    const tr = project.sides[activeSide].objectsById[id]!.transform;
    const x = p.x * w - tr.centerX,
      y = p.y * h - tr.centerY;
    const theta = (tr.rotationDeg * Math.PI) / 180;
    const u = 0.5 + ((x * Math.cos(theta) + y * Math.sin(theta)) * (tr.flipX ? -1 : 1)) / tr.width;
    const v = 0.5 + ((y * Math.cos(theta) - x * Math.sin(theta)) * (tr.flipY ? -1 : 1)) / tr.height;
    if (u < 0 || u > 1 || v < 0 || v > 1) return;
    return {
      x: (box.x + u * box.width) / dimensions.width,
      y: (box.y + v * box.height) / dimensions.height,
    };
  }
  function show(p: Point) {
    const next = { x: limit(p.x), y: limit(p.y) };
    setCursor(next);
    const img = canvas.current!,
      ctx = lens.current?.getContext("2d");
    if (ctx && tool !== "pan") {
      ctx.clearRect(0, 0, 88, 88);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, next.x * img.width - 5.5, next.y * img.height - 5.5, 11, 11, 0, 0, 88, 88);
      ctx.strokeStyle = "#fff";
      ctx.strokeRect(39, 39, 10, 10);
      ctx.strokeStyle = "#111";
      ctx.strokeRect(40, 40, 8, 8);
    }
  }
  function update(e: PointerEvent) {
    const p = point(e),
      g = gesture.current;
    if (g && g.pointer !== e.pointerId) return;
    if (tool !== "pan") show(p);
    if (!g) return;
    if (tool === "pan") {
      const dx = e.clientX - g.start.x,
        dy = e.clientY - g.start.y;
      setPan({
        x: Math.min(width / 2, Math.max(-width / 2, g.origin.x + dx)),
        y: Math.min(height / 2, Math.max(-height / 2, g.origin.y + dy)),
      });
    } else if (tool !== "pick") {
      const target = map(p);
      if (!target || target.x < 0 || target.x > 1 || target.y < 0 || target.y > 1) return;
      const prior = g.points.at(-1);
      if (prior && Math.hypot((prior.x - target.x) * width, (prior.y - target.y) * height) < 1)
        return;
      g.points.push(target);
      if (!hoodie) {
        const el = canvas.current!,
          ctx = el.getContext("2d")!;
        ctx.save();
        ctx.globalCompositeOperation =
          tool === "erase" && !mask ? "destination-out" : "source-over";
        ctx.fillStyle = tool === "erase" ? "#000" : "#8aa9ba";
        ctx.globalAlpha = 0.6;
        ctx.beginPath();
        ctx.arc(
          p.x * el.width,
          p.y * el.height,
          (diameter * 0.5 * el.width) / dimensions.width,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.restore();
      }
    }
  }
  function finish(points: Point[]) {
    if (points.length) stroke({ points, diameter, softness, restore: tool === "restore" });
  }
  const wheelTimer = useRef(0);
  const wheelState = useRef<typeof latest.current>(null);
  const commitWheel = useEffectEvent(() => {
    const next = wheelState.current;
    if (!next) return;
    wheelState.current = null;
    native(next.zoom * fit >= 0.95);
  });
  const wheel = useEffectEvent((event: WheelEvent) => {
    const r = holder.current!.getBoundingClientRect();
    if (!localWheel(event, r) || !frame) return;
    event.preventDefault();
    if (gesture.current || touches.current.size) return;
    const base = wheelState.current ?? { zoom, origin: pan };
    const n = Math.max(
      Math.min(0.25, 1 / fit),
      Math.min(Math.max(8, 2 / fit), base.zoom * wheelFactor(event, r.height)),
    );
    const x = event.clientX - r.left - r.width / 2,
      y = event.clientY - r.top - r.height / 2;
    const clamp = (v: number, end: number) => Math.min(end, Math.max(-end, v));
    wheelState.current = {
      zoom: n,
      origin: {
        x: clamp(x + ((base.origin.x - x) * n) / base.zoom, (w * fit * n) / 2),
        y: clamp(y + ((base.origin.y - y) * n) / base.zoom, (h * fit * n) / 2),
      },
    };
    if (!queued.current)
      queued.current = requestAnimationFrame(() => {
        queued.current = 0;
        const next = wheelState.current;
        if (next) {
          setZoom(next.zoom);
          setPan(next.origin);
        }
      });
    clearTimeout(wheelTimer.current);
    wheelTimer.current = window.setTimeout(commitWheel, 160);
  });
  useEffect(() => {
    const el = holder.current!;
    const handle = (e: WheelEvent) => wheel(e);
    el.addEventListener("wheel", handle, { passive: false });
    return () => {
      clearTimeout(wheelTimer.current);
      el.removeEventListener("wheel", handle);
    };
  }, []);
  function changeZoom(n: number, actual = false) {
    wheelState.current = null;
    clearTimeout(wheelTimer.current);
    setZoom(actual ? n : Math.max(Math.min(0.25, 1 / fit), Math.min(Math.max(8, 2 / fit), n)));
    setPan({ x: 0, y: 0 });
    native(actual);
  }
  return (
    <div className="ds-pixel-stage">
      <div
        ref={holder}
        dir="ltr"
        className="ds-pixel-viewport"
        data-bg={mode}
        data-check={grid}
        data-zoom={zoom}
        data-tool={tool}
        tabIndex={0}
        role="application"
        aria-label={t.brushHelp}
        onKeyDown={(e) => {
          const p = cursor ?? center;
          if (e.key.startsWith("Arrow")) {
            e.preventDefault();
            const step = e.shiftKey ? 10 : 1;
            show({
              x: p.x + (e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0) / w,
              y: p.y + (e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0) / h,
            });
          } else if (e.key === " ") {
            e.preventDefault();
            const q = map(p);
            if (!q) return;
            if (tool === "pick") pick(q);
            else if (tool !== "pan") finish([q]);
          }
        }}
        onPointerDown={(e) => {
          if (!frame || e.button !== 0) return;
          if (wheelState.current) {
            wheelState.current = null;
            clearTimeout(wheelTimer.current);
            cancelAnimationFrame(queued.current);
            queued.current = 0;
          }
          if (e.pointerType === "touch" && touches.current.size >= 2) return;
          if (e.pointerType === "touch") {
            touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            e.currentTarget.setPointerCapture(e.pointerId);
            const fingers = pair();
            if (fingers) {
              gesture.current = null;
              setCursor(null);
              pinch.current = { ...fingers, ...(latest.current ?? { zoom, origin: pan }) };
              if (!hoodie && (tool === "erase" || tool === "restore")) {
                paintFrame(canvas.current!.getContext("2d")!, frame, mask);
              }
              return;
            }
          }
          if (gesture.current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          gesture.current = {
            pointer: e.pointerId,
            start: { x: e.clientX, y: e.clientY },
            origin: pan,
            points: [],
          };
          update(e);
        }}
        onPointerMove={(e) => {
          if (touches.current.has(e.pointerId))
            touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (touches.current.size === 1 && pinch.current) {
            const next = latest.current ?? pinch.current;
            const current = { x: e.clientX, y: e.clientY };
            const old = pinch.current.center;
            latest.current = {
              zoom: next.zoom,
              origin: {
                x: Math.min(width / 2, Math.max(-width / 2, next.origin.x + current.x - old.x)),
                y: Math.min(height / 2, Math.max(-height / 2, next.origin.y + current.y - old.y)),
              },
            };
            pinch.current.center = current;
            if (!queued.current)
              queued.current = requestAnimationFrame(() => {
                queued.current = 0;
                if (latest.current) setPan(latest.current.origin);
              });
            return;
          }
          const start = pinch.current,
            fingers = pair();
          if (!start) return update(e);
          if (!fingers) return;
          const n = Math.max(
            Math.min(0.25, 1 / fit),
            Math.min(Math.max(8, 2 / fit), (start.zoom * fingers.distance) / start.distance),
          );
          const ratio = n / start.zoom;
          latest.current = {
            zoom: n,
            origin: {
              x: Math.max(
                (-w * fit * n) / 2,
                Math.min(
                  (w * fit * n) / 2,
                  fingers.center.x + (start.origin.x - start.center.x) * ratio,
                ),
              ),
              y: Math.max(
                (-h * fit * n) / 2,
                Math.min(
                  (h * fit * n) / 2,
                  fingers.center.y + (start.origin.y - start.center.y) * ratio,
                ),
              ),
            },
          };
          if (!queued.current)
            queued.current = requestAnimationFrame(() => {
              queued.current = 0;
              const next = latest.current;
              if (next) {
                setZoom(next.zoom);
                setPan(next.origin);
              }
            });
        }}
        onPointerUp={(e) => {
          const g = gesture.current;
          if (!g || g.pointer !== e.pointerId) return;
          update(e);
          gesture.current = null;
          const p = map(point(e));
          if (tool === "pick" && p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) pick(p);
          else finish(g.points);
          setCursor(null);
        }}
        onLostPointerCapture={(e) => {
          touches.current.delete(e.pointerId);
          if (!touches.current.size && pinch.current) {
            cancelAnimationFrame(queued.current);
            queued.current = 0;
            const next = latest.current;
            if (next) {
              setZoom(next.zoom);
              setPan(next.origin);
              native(next.zoom * fit >= 0.95);
            }
            latest.current = null;
            pinch.current = null;
          } else if (pinch.current) {
            const fingers = pair();
            if (!fingers && touches.current.size === 1)
              pinch.current.center = Array.from(touches.current.values())[0]!;
            if (fingers)
              pinch.current = { ...fingers, ...(latest.current ?? { zoom, origin: pan }) };
          }
          if (gesture.current?.pointer === e.pointerId) {
            gesture.current = null;
            setCursor(null);
            const el = canvas.current!;
            if (frame && !hoodie) paintFrame(el.getContext("2d")!, frame, mask);
          }
        }}
        onPointerLeave={() => {
          if (!gesture.current) setCursor(null);
        }}
      >
        <canvas
          ref={canvas}
          aria-label={hoodie ? t.hoodie : t.source}
          style={{ width, height, left, top }}
        />
        {cursor && tool !== "pan" && (
          <i
            className="ds-pixel-tip"
            style={{
              left: left + cursor.x * width,
              top: top + cursor.y * height,
              ...tip,
            }}
          />
        )}
        <canvas
          ref={lens}
          className="ds-pixel-lens"
          hidden={tool === "pan" || !cursor}
          width={88}
          height={88}
          style={{
            left: cursor && cursor.x < 0.5 ? "auto" : 8,
            right: cursor && cursor.x < 0.5 ? 8 : "auto",
          }}
        />
      </div>
      <div className="ds-pixel-zoom" role="group" aria-label={t.viewTools}>
        <button
          type="button"
          aria-pressed={before}
          className="ds-compare"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            compare(true);
          }}
          onLostPointerCapture={() => compare(false)}
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") compare(true);
          }}
          onKeyUp={() => compare(false)}
          onBlur={() => compare(false)}
        >
          {t.before}
        </button>
        <button
          type="button"
          data-tooltip={t.zoomOut}
          aria-label={t.zoomOut}
          onClick={() => changeZoom(zoom / 1.5)}
        >
          −
        </button>
        <button type="button" onClick={() => changeZoom(1)} data-tooltip={t.fit} aria-label={t.fit}>
          <StudioIcon name="expand" />
        </button>
        <button type="button" dir="ltr" onClick={() => changeZoom(1 / fit, true)}>
          1:1
        </button>
        <button
          type="button"
          data-tooltip={t.zoomIn}
          aria-label={t.zoomIn}
          onClick={() => changeZoom(zoom * 1.5)}
        >
          +
        </button>
      </div>
    </div>
  );
}
