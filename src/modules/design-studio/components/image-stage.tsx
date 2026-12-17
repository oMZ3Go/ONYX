import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import type { Point } from "../editor/coordinates";
import { decodeOriginal } from "../editor/decoded-image";
import {
  clamp,
  finishLasso,
  handles,
  maxImageZoom,
  reframe,
  resizeCrop,
  sourceBox,
  type CropHandle,
  type ImageDraft,
  type ImageMask,
} from "../editor/image-model";
import { maskPath } from "../editor/image-render";
import type { StudioCopy } from "../types";

export type ImageTool = "crop" | "mask" | "lasso" | "polygon";
export interface EditSource {
  src: string;
  width: number;
  height: number;
}
type StageProps = {
  source: EditSource;
  draft: ImageDraft;
  labels: StudioCopy["imageEditing"];
  ratio: number | null;
  tool: ImageTool;
  drawing: boolean;
  corners: readonly Point[];
  onPoint: (point: Point, close: boolean) => void;
  onChange: (draft: ImageDraft) => void;
  onDraw: (mask: ImageMask | null) => void;
  onGesture: (active: boolean) => void;
};
type Gesture = {
  mode: CropHandle | "pan" | "pinch" | "draw" | "point" | "ignore";
  draft: ImageDraft;
  start: Point;
  distance: number;
};
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const arrow = (event: KeyboardEvent, step: number) => {
  const x = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
  const y = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
  if (!x && !y) return;
  event.preventDefault();
  return { x, y };
};

export function ImageStage({
  source,
  draft,
  tool,
  drawing,
  corners,
  onPoint,
  labels,
  ratio,
  onChange,
  onDraw,
  onGesture,
}: StageProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const [image, setImage] = useState<HTMLImageElement>();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [stroke, setStroke] = useState<Point[]>([]);
  const [cursor, setCursor] = useState<Point>();
  const { crop, imageEdit: edit } = draft;
  useEffect(() => {
    const surface = stage.current!;
    // Own the stroke through touchend. Otherwise Chromium may treat the next
    // tap on Apply as a fling stop and suppress its click after a quick lasso.
    const claim = (event: TouchEvent) => {
      if (event.cancelable && gesture.current) event.preventDefault();
    };
    surface.addEventListener("touchmove", claim, { passive: false });
    return () => surface.removeEventListener("touchmove", claim);
  }, []);
  const polygon = tool === "polygon";
  const cropping = tool === "crop";
  useEffect(() => {
    if (!drawing) {
      gesture.current = null;
      pointers.current.clear();
    }
  }, [drawing]);
  // Coordinates from authored pixels to CSS pixels. Only backing pixels use DPR.
  const pad = cropping ? 22 : 12;
  const scale = Math.max(
    0.0001,
    Math.min(
      (size.width - pad * 2) / (cropping ? source.width : crop.width),
      (size.height - pad * 2) / (cropping ? source.height : crop.height),
    ),
  );
  const width = crop.width * scale,
    height = crop.height * scale;
  const x =
    (size.width - width) / 2 + (cropping ? (crop.x - (source.width - crop.width) / 2) * scale : 0);
  const y =
    (size.height - height) / 2 +
    (cropping ? (crop.y - (source.height - crop.height) / 2) * scale : 0);
  useEffect(() => {
    let active = true;
    void decodeOriginal(source.src).then((img) => {
      if (active) setImage(img);
    });
    return () => {
      active = false;
    };
  }, [source.src]);
  useLayoutEffect(() => {
    const target = canvas.current!;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(target);
    return () => {
      observer.disconnect();
      target.width = target.height = 0;
    };
  }, []);
  useLayoutEffect(() => {
    const target = canvas.current!;
    if (!size.width || !size.height || !image) return;
    const frame = requestAnimationFrame(() => {
      const dpr = Math.min(2, window.devicePixelRatio);
      const pixelsX = Math.round(size.width * dpr),
        pixelsY = Math.round(size.height * dpr);
      // One display-sized allocation per viewport size, never per gesture.
      if (target.width !== pixelsX) target.width = pixelsX;
      if (target.height !== pixelsY) target.height = pixelsY;
      const ctx = target.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.width, size.height);
      const src = sourceBox(draft, source);
      const factor = scale * edit.zoom;
      const imageX = x - src.x * factor,
        imageY = y - src.y * factor;
      ctx.drawImage(image, imageX, imageY, source.width * factor, source.height * factor);
      const mask =
        polygon && drawing
          ? corners.length > 2
            ? { type: "custom" as const, points: corners }
            : { type: "rectangle" as const }
          : stroke.length > 2
            ? { type: "custom" as const, points: stroke }
            : drawing && edit.mask.type !== "custom"
              ? { type: "rectangle" as const }
              : edit.mask;
      const edge = new Path2D();
      edge.addPath(
        new Path2D(maskPath(mask)),
        new DOMMatrix([width / 100, 0, 0, height / 100, x, y]),
      );
      const outside = new Path2D(edge);
      outside.rect(-1, -1, size.width + 2, size.height + 2);
      ctx.fillStyle = "rgba(5,15,23,.68)";
      ctx.fill(outside, "evenodd");
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#071a25";
      ctx.stroke(edge);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#fff";
      ctx.stroke(edge);
      if (cropping) {
        ctx.beginPath();
        ctx.rect(x, y, width, height);
        ctx.stroke();
        ctx.clip();
        ctx.globalAlpha = 0.36;
        for (const n of [1 / 3, 2 / 3]) {
          ctx.fillStyle = "#fff";
          ctx.fillRect(x + width * n, y, 1, height);
          ctx.fillRect(x, y + height * n, width, 1);
        }
        ctx.globalAlpha = 1;
      }
      if (polygon) {
        const points = drawing ? corners : edit.mask.type === "custom" ? edit.mask.points : [];
        if (points.length) {
          const line = new Path2D();
          for (const [index, p] of points.entries()) {
            const px = x + p.x * width,
              py = y + p.y * height;
            if (index === 0) line.moveTo(px, py);
            else line.lineTo(px, py);
          }
          if (!drawing) line.closePath();
          ctx.fillStyle = "rgba(129,207,242,.12)";
          ctx.fill(line);
          if (drawing && cursor) line.lineTo(x + cursor.x * width, y + cursor.y * height);
          ctx.lineWidth = 3.5;
          ctx.strokeStyle = "#071a25";
          ctx.stroke(line);
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = "#b7e9ff";
          ctx.stroke(line);
          points.forEach((p, i) => {
            ctx.beginPath();
            ctx.arc(x + p.x * width, y + p.y * height, i === 0 ? 6 : 3.8, 0, Math.PI * 2);
            ctx.fillStyle = i === 0 ? "#51e0f1" : "white";
            ctx.fill();
            ctx.strokeStyle = "#071a25";
            ctx.stroke();
          });
        }
      }
      if (cursor && drawing && !polygon) {
        ctx.beginPath();
        ctx.arc(x + cursor.x * width, y + cursor.y * height, 5, 0, 2 * Math.PI);
        ctx.fillStyle = "white";
        ctx.strokeStyle = "black";
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    });
    return () => cancelAnimationFrame(frame);
  }, [
    cursor,
    polygon,
    corners,
    draft,
    source,
    scale,
    x,
    y,
    width,
    height,
    size,
    edit,
    image,
    stroke,
    drawing,
    cropping,
  ]);

  const point = (e: PointerEvent) => {
    const rect = canvas.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * size.width) / rect.width,
      y: ((e.clientY - rect.top) * size.height) / rect.height,
    };
  };
  const maskPoint = (p: Point) => ({
    x: clamp((p.x - x) / width, 0, 1),
    y: clamp((p.y - y) / height, 0, 1),
  });
  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || pointers.current.size >= 2) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    onGesture(true);
    setCursor(undefined);
    const p = point(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 2) {
      const first = pointers.current.values().next().value!;
      const before = gesture.current?.draft ?? draft;
      setStroke([]);
      onChange(before);
      gesture.current = {
        mode: "pinch",
        draft: before,
        start: middle(first, p),
        distance: Math.max(1, distance(first, p)),
      };
      return;
    }
    const handle = (e.target as HTMLElement).closest<HTMLElement>("[data-handle]")?.dataset
      .handle as CropHandle | undefined;
    gesture.current = {
      mode: handle ?? (drawing ? (polygon ? "point" : "draw") : "pan"),
      draft,
      start: p,
      distance: 0,
    };
    if (drawing && !polygon) setStroke([maskPoint(p)]);
  };
  const move = (e: PointerEvent<HTMLDivElement>, finish = false) => {
    const active = gesture.current;
    if (!active && polygon && drawing && e.pointerType === "mouse" && !e.buttons)
      setCursor(maskPoint(point(e)));
    if (!active || !pointers.current.has(e.pointerId)) return;
    const p = point(e);
    pointers.current.set(e.pointerId, p);
    const { mode, start, draft: before } = active;
    if (mode === "ignore") return;
    if (mode === "point") {
      if (distance(start, p) > 7) {
        active.mode = "ignore";
        return;
      }
      if (!finish) return;
      const first = corners[0];
      const close =
        !!first &&
        corners.length >= 3 &&
        distance({ x: x + first.x * width, y: y + first.y * height }, p) <
          (e.pointerType === "touch" ? 18 : 10);
      if (close || (p.x >= x && p.x <= x + width && p.y >= y && p.y <= y + height))
        onPoint(maskPoint(p), close);
      return;
    }
    if (mode === "draw") {
      const next = maskPoint(p);
      const points = stroke.length > 4096 ? stroke.filter((_, i) => !(i % 2)) : stroke;
      const updated =
        points.length && distance(next, points[points.length - 1]!) < 0.00025
          ? points
          : [...points, next];
      if (finish) {
        onDraw(finishLasso(updated));
        setStroke([]);
      } else setStroke(updated);
      return;
    }
    if (mode === "pinch" || mode === "pan") {
      const [a, b] = pointers.current.values();
      const center = b ? middle(a!, b) : p;
      const from = before.imageEdit.zoom;
      const zoom = b ? clamp((from * distance(a!, b)) / active.distance, 1, maxImageZoom) : from;
      const shift = (old: number, next: number, origin: number) =>
        ((old - origin) / from - (next - origin) / zoom) / scale;
      onChange(
        reframe(before, source, {
          zoom,
          centerX:
            before.imageEdit.centerX + shift(start.x, center.x, x + width / 2) / source.width,
          centerY:
            before.imageEdit.centerY + shift(start.y, center.y, y + height / 2) / source.height,
        }),
      );
    } else {
      const delta = { x: (p.x - start.x) / scale, y: (p.y - start.y) / scale };
      onChange(reframe(before, source, {}, resizeCrop(before.crop, source, mode, delta, ratio)));
    }
  };
  const end = (e: PointerEvent<HTMLDivElement>, cancel = false) => {
    if (!pointers.current.has(e.pointerId)) return;
    if (cancel) {
      if (gesture.current) onChange(gesture.current.draft);
      setStroke([]);
    } else if (
      gesture.current &&
      (gesture.current.mode === "point" ||
        gesture.current.mode === "draw" ||
        gesture.current.mode === "pinch" ||
        distance(gesture.current.start, point(e)) > 0)
    )
      move(e, true);
    onGesture(false);
    gesture.current = null;
    pointers.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const keyboard = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (drawing) {
      const current = cursor ?? { x: 0.5, y: 0.5 };
      const delta = arrow(e, e.shiftKey ? 0.05 : 0.01);
      if (delta)
        setCursor({ x: clamp(current.x + delta.x, 0, 1), y: clamp(current.y + delta.y, 0, 1) });
      if (e.key === " ") {
        e.preventDefault();
        if (polygon) {
          onPoint(current, false);
          return;
        }
        onGesture(true);
        if (stroke.length < 4096) setStroke([...stroke, current]);
      }
      if (!polygon && e.key === "Enter") {
        e.preventDefault();
        onGesture(false);
        onDraw(finishLasso(stroke));
        setStroke([]);
        setCursor(undefined);
      }
    } else {
      const delta = arrow(e, e.shiftKey ? 0.05 : 0.01);
      if (delta)
        onChange(
          reframe(draft, source, {
            centerX: edit.centerX - delta.x,
            centerY: edit.centerY - delta.y,
          }),
        );
    }
  };
  return (
    <div
      className="ds-image-stage"
      ref={stage}
      data-drawing={drawing}
      onPointerDown={start}
      onPointerMove={(e) => move(e)}
      onPointerLeave={() => {
        if (polygon) setCursor(undefined);
      }}
      onPointerUp={(e) => end(e)}
      onPointerCancel={(e) => end(e, true)}
      onLostPointerCapture={(e) => end(e, true)}
    >
      <canvas
        className="ds-image-canvas"
        ref={canvas}
        tabIndex={0}
        aria-label={
          (polygon && drawing ? labels.markCorners : drawing ? labels.draw : labels.pan) +
          ". " +
          labels.keyboard
        }
        onKeyDown={keyboard}
      />
      {cropping &&
        handles.map((handle) => (
          <button
            key={handle}
            type="button"
            className="ds-crop-handle"
            style={{
              left: x + width * (handle.includes("w") ? 0 : handle.includes("e") ? 1 : 0.5),
              top: y + height * (handle.includes("n") ? 0 : handle.includes("s") ? 1 : 0.5),
              cursor: handle + "-resize",
              width: Math.min(44, width * 0.48),
              height: Math.min(44, height * 0.48),
            }}
            data-handle={handle}
            aria-label={labels.resize + " · " + labels.directions[handle]}
            onKeyDown={(e) => {
              const delta = arrow(
                e,
                Math.max(1, Math.min(source.width, source.height) * (e.shiftKey ? 0.05 : 0.01)),
              );
              if (delta)
                onChange(
                  reframe(draft, source, {}, resizeCrop(crop, source, handle, delta, ratio)),
                );
            }}
          />
        ))}
    </div>
  );
}
