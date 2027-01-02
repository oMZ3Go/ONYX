"use client";
import { hoodOffset, hoodViewFor, projectedParts, shiftTransform } from "./hood-view";
import { pressIntent, withinFrame } from "./gesture-intent";
import { wrapToolsAvailable } from "./availability";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from "react";
import { Stage, Layer, Group, Image as KonvaImage, Shape } from "react-konva";
import { drawEditedImage, maskPath as imageMaskPath } from "./image-render";
import type Konva from "konva";
import type { DesignObject, Transform } from "./document";
import type { Editor } from "./use-editor";
import type { LocalizedStudioProps, Side } from "../types";
import { clientToPreview, apply, objectToDocument } from "./coordinates";
import { StudioIcon } from "../components/studio-icon";
import {
  magneticMove,
  garmentCenter,
  noSnapLines,
  registerGrid,
  type GridRegistration,
  type SnapLines,
} from "../grid";
import { rotateSelection } from "./rotation";
import { needsViewportPaint } from "./paint-extent";
import {
  selectionFrame,
  handleDirections,
  resizeSelection,
  resizeCursor,
  resizeHandles,
  rotationHandleOffset,
  type ResizeHandle,
} from "./resize";
import { resolveCatalogSource } from "./catalog-assets";
import { embeddedURL } from "../projects/active-resources";
import { isMaster } from "../pixels/png";
import { decodeOriginal, releaseOriginal } from "./decoded-image";
import { TextPaint, useSurfaceFonts } from "./text-paint";
import { VectorPaint } from "./vector-paint";
import { dragShapeHandle, shapeHandles, type ShapeHandle } from "./shape-handles";
import { vectorName } from "./vector-catalog";
import { NativeTextEditor } from "./native-text-editor";
import { hasSeamRegistration, seamScene } from "./seam-mapping";
import { vectorRegistration } from "./garment-parts";
import { garmentPartClip, vectorMaskURL } from "./vector-hoodie";
import {
  decorationMask,
  fullyClippedFrame,
  onDecorationSurface,
  SurfaceHits,
  coveredByHood,
} from "./decoration-surface";
import { MoveGrip, useHiddenLayers } from "./selection-recovery";
import { garmentLabels } from "./garment-actions";
import { FragmentHits } from "./seam-controls";
import { ProjectedFragment, SourceRemainder } from "./seam-paint";
import { renderPixelRatio } from "./render-quality";
import type { artworkViewport } from "../viewport";

export interface SurfaceProps extends LocalizedStudioProps {
  resizingColumns?: boolean;
  snapStep?: number;
  smartAlignment?: boolean;
  rotationSnap?: boolean;
  editor: Editor;
  side: Side;
  interactive: boolean;
  zoom: number;
  maskSrc: string;
  viewportFrame?: ReturnType<typeof artworkViewport>;
}
function Artwork({
  object,
  editor,
  transform,
  onError,
}: {
  object: Extract<DesignObject, { kind: "artwork" | "image" }>;
  editor: Editor;
  transform: Transform;
  onError: () => void;
}) {
  const [image, setImage] = useState<HTMLImageElement>();
  const asset = editor.state.project.assets[object.assetId];
  const source =
    asset?.source.kind === "local"
      ? editor.controller.uploads.resolve(asset.id)?.url
      : asset && resolveCatalogSource(asset);
  const src = source && (embeddedURL(source) ?? source);
  const assetId = asset?.id;
  const sourceWidth = asset?.pixels?.width,
    sourceHeight = asset?.pixels?.height;
  useEffect(() => {
    if (!src) {
      if (assetId) onError();
      return;
    }
    let active = true;
    void decodeOriginal(src)
      .then((img) => {
        if (active) {
          if (img.naturalWidth !== sourceWidth || img.naturalHeight !== sourceHeight) onError();
          else setImage(img);
        }
      })
      .catch(() => {
        if (active) onError();
      });
    return () => {
      active = false;
      if (assetId && isMaster(assetId)) releaseOriginal(src);
    };
  }, [src, sourceWidth, sourceHeight, onError, assetId]);
  if (object.crop && object.imageEdit) {
    const draft = { crop: object.crop, imageEdit: object.imageEdit };
    return (
      <Shape
        x={transform.centerX}
        y={transform.centerY}
        offsetX={transform.width / 2}
        offsetY={transform.height / 2}
        scaleX={transform.flipX ? -1 : 1}
        scaleY={transform.flipY ? -1 : 1}
        rotation={transform.rotationDeg}
        opacity={object.opacity}
        listening={false}
        perfectDrawEnabled={false}
        sceneFunc={(context) => {
          if (image)
            drawEditedImage(context._context, image, draft, transform.width, transform.height);
        }}
      />
    );
  }
  return (
    <KonvaImage
      image={image}
      crop={object.crop}
      x={transform.centerX}
      y={transform.centerY}
      width={transform.width}
      height={transform.height}
      offsetX={transform.width / 2}
      offsetY={transform.height / 2}
      rotation={transform.rotationDeg}
      opacity={object.opacity}
      scaleX={transform.flipX ? -1 : 1}
      scaleY={transform.flipY ? -1 : 1}
      listening={false}
    />
  );
}

export default function EditorSurface({
  editor,
  resizingColumns = false,
  side,
  interactive,
  snapStep,
  smartAlignment,
  rotationSnap = true,
  zoom,
  maskSrc,
  viewportFrame,
  copy,
  locale,
}: SurfaceProps) {
  const { state, controller } = editor,
    doc = state.project.sides[side];
  const center = garmentCenter(side, doc.space);
  const host = useRef<HTMLDivElement>(null);
  const maskNamespace = useId();
  const lastTextPress = useRef<{ id: string; time: number; x: number; y: number } | null>(null);
  const fonts = useSurfaceFonts(state.project);
  const layer = useRef<Konva.Layer>(null);
  const [dpr, setDpr] = useState(() => window.devicePixelRatio || 1);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [failed, setFailed] = useState(false);
  const [onError] = useState(() => () => setFailed(true));
  const gesture = useRef<{
    id: number;
    pointer: number;
    startedAt: number;
    start: { x: number; y: number };
    before: Readonly<Record<string, Transform>>;
    box: ReturnType<typeof selectionFrame>;
    operation: "move" | "rotate" | ResizeHandle | ShapeHandle;
    rect: DOMRect;
    grid?: GridRegistration;
    lines: SnapLines;
    rotationPoint?: { x: number; y: number; bypass: boolean };
  } | null>(null);
  const pending = useRef<{
    intent: ReturnType<typeof pressIntent>;
    start: Pick<PointerEvent, "clientX" | "clientY" | "pointerId" | "timeStamp">;
    id?: string;
    additive: boolean;
    move: boolean;
    operation: "move" | "rotate" | ResizeHandle | ShapeHandle;
    revision: number;
    selection: readonly string[];
  } | null>(null);
  useEffect(() => {
    function reset() {
      const g = gesture.current;
      const pointer = pending.current?.intent.pointer ?? g?.pointer;
      pending.current?.intent.end();
      pending.current = null;
      gesture.current = null;
      if (g && g.id === controller.getGesture()?.id) controller.cancel();
      if (pointer !== undefined && host.current?.hasPointerCapture(pointer))
        host.current.releasePointerCapture(pointer);
    }
    const second = (e: globalThis.PointerEvent) => {
      const owner = pending.current?.intent.pointer ?? gesture.current?.pointer;
      if (owner !== undefined && e.pointerId !== owner) reset();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") reset();
    };
    const hidden = () => {
      if (document.hidden) reset();
    };
    const unsubscribe = controller.subscribe(() => {
      const active = gesture.current;
      if (active && controller.getGesture()?.id !== active.id) reset();
    });
    window.addEventListener("pointerdown", second, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", reset);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      unsubscribe();
      window.removeEventListener("pointerdown", second, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", reset);
      document.removeEventListener("visibilitychange", hidden);
      reset();
    };
  }, [controller, interactive]);
  const frame = useRef(0),
    sample = useRef<{ x: number; y: number; bypass: boolean } | null>(null);
  useEffect(() => {
    const element = host.current!;
    const claimArtworkMove = (event: TouchEvent) => {
      // Chromium can consume the next button tap as a fling stop after an unclaimed drag.
      const active = gesture.current;
      if (
        event.cancelable &&
        event.touches.length === 1 &&
        active &&
        controller.getGesture()?.id === active.id
      )
        event.preventDefault();
    };
    element.addEventListener("touchmove", claimArtworkMove, { passive: false });
    return () => element.removeEventListener("touchmove", claimArtworkMove);
  }, [controller]);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        controller.cancel();
        const { width, height } = entry.contentRect;
        setSize({ width, height });
      }
    });
    observer.observe(host.current!);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame.current);
      controller.cancel();
    };
  }, [controller]);
  useEffect(() => {
    controller.cancel();
  }, [controller, zoom, interactive]);
  useEffect(() => {
    let query: MediaQueryList;
    const update = () => {
      setDpr(window.devicePixelRatio || 1);
      query?.removeEventListener("change", update);
      query = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      query.addEventListener("change", update);
    };
    update();
    return () => query.removeEventListener("change", update);
  }, []);
  const transforms = (object: DesignObject) =>
    side === state.activeSide ? (state.transient[object.id] ?? object.transform) : object.transform;
  const paint = (object: DesignObject, transform: Transform) => {
    if (object.kind === "sticker" || object.kind === "shape")
      return (
        <VectorPaint
          key={object.id}
          object={state.vectorPreview?.id === object.id ? state.vectorPreview : object}
          transform={transform}
        />
      );
    if (object.kind !== "text")
      return (
        <Artwork
          key={object.id}
          object={object}
          transform={transform}
          editor={editor}
          onError={onError}
        />
      );
    const text = state.transientText[object.id] ?? object;
    return fonts.ready(text) ? (
      <TextPaint
        key={object.id}
        object={text}
        transform={transform}
        appearance={state.textAppearance?.id === object.id ? state.textAppearance : undefined}
      />
    ) : null;
  };
  const editing =
    state.editingText?.side === side ? doc.objectsById[state.editingText.id] : undefined;
  // A mask toggle must not move the sampling grid or change the backing density.
  // Art wholly in its native plane uses the compact garment bitmap in both modes.
  // Extending beyond that plane uses the same bounded screen bitmap in both modes.
  const overflow = needsViewportPaint(doc, side === state.activeSide ? state.transient : undefined);
  const hood = hoodViewFor(state, side);
  const exposed = hood !== "natural";
  const offset = (o: DesignObject) => hoodOffset(hood, o.garmentPart);
  const expanded = overflow || hood === "unfold" ? viewportFrame : undefined;
  const registered = hasSeamRegistration(state.project);
  const vector = registered && state.project.garment.registration === vectorRegistration;
  const maskPath = vector
    ? vectorMaskURL(side)
    : registered
      ? decorationMask(side, maskSrc)
      : maskSrc;
  const mask = embeddedURL(maskPath) ?? maskPath;
  const restrictPaint = (object: DesignObject, key: string, artwork: ReactNode) => {
    if (!vector || (!object.garmentPart && !(exposed && state.clipGarment))) return artwork;
    return projectedParts(hood, object.garmentPart, transforms(object)).map((part, i) => (
      <Group
        key={key + ":" + i}
        y={hoodOffset(hood, part)}
        clipFunc={() => [garmentPartClip(side, part, exposed)]}
      >
        {artwork}
      </Group>
    ));
  };
  // Fix the compact coordinate system to the document. Remembering the first
  // measured host size introduces slightly different X/Y sampling after a
  // panel resize or remount because CSS rounds each physical axis separately.
  // Bound the bootstrap canvas as well, before Konva receives its fit density.
  const compactUnits = Math.min(1, 512 / Math.max(doc.space.width, doc.space.height));
  const stageWidth = expanded?.width ?? doc.space.width * compactUnits;
  const stageHeight = expanded?.height ?? doc.space.height * compactUnits;
  // The expanded stage draws in screen CSS pixels so zooming out never allocates
  // a canvas larger than the viewport. Its origin still follows this garment side.
  const stageScale = expanded ? zoom / 100 : 1;
  const pixelRatio = expanded
    ? renderPixelRatio(stageWidth, stageHeight, dpr, 100)
    : renderPixelRatio(stageWidth, stageHeight, dpr * (size.width / stageWidth), zoom);
  const garmentBitmap = !expanded;
  const deferDensity = resizingColumns && garmentBitmap;
  const settlingColumn = useRef(false);
  useLayoutEffect(() => {
    const current = layer.current;
    if (!current) return;
    const canvas = current.getCanvas();
    let frame = 0;
    let disposed = false;
    const settle = () => {
      if (disposed) return;
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          settlingColumn.current = false;
          refresh();
        });
      });
    };
    const refresh = () => {
      // ResizeObserver can deliver a new fit before React receives transitionrun,
      // or while a previous transition's release is queued. Check the actual
      // row animation at the point where Konva would clear the live bitmap.
      if (canvas.getPixelRatio() !== pixelRatio) {
        const transition =
          garmentBitmap &&
          host.current
            ?.closest(".ds-layout")
            ?.getAnimations()
            .find(
              (animation) =>
                animation instanceof CSSTransition &&
                animation.transitionProperty === "grid-template-rows" &&
                (animation.playState === "running" || animation.playState === "paused"),
            );
        if (transition) {
          // A reversal rejects finished. Recheck the replacement on either path.
          void transition.finished.then(settle, settle);
          return;
        }
        canvas.setPixelRatio(pixelRatio);
      }
      current.draw();
    };
    const smooth = () => {
      current.getContext().imageSmoothingEnabled = true;
      current.getContext().imageSmoothingQuality = "high";
    };
    current.on("beforeDraw.onyx-quality", smooth);
    if (deferDensity) settlingColumn.current = true;
    else if (settlingColumn.current) settle();
    else refresh();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      current.off("beforeDraw.onyx-quality", smooth);
    };
  }, [pixelRatio, stageWidth, stageHeight, deferDensity, garmentBitmap]);
  const unmaskedX = expanded?.originX,
    unmaskedY = expanded?.originY;
  // React commits the garment and the viewport-sized canvas offset together.
  // Flush Konva's new origin before that frame is painted, instead of on the next frame.
  useLayoutEffect(() => {
    if (unmaskedX !== undefined && unmaskedY !== undefined) layer.current?.draw();
  }, [unmaskedX, unmaskedY, hood]);
  const { incoming, outgoing } = seamScene(state.project, side, state.transient);
  const selected = state.selection[side]
    .map((id) => doc.objectsById[id]!)
    .filter((o) => o?.visible && !o.locked && !coveredByHood(side, hood, o));
  const rotation = side === state.activeSide ? state.rotationPreview : undefined;
  const box =
    rotation?.frame ??
    (selected.length
      ? selectionFrame(selected.map((o) => shiftTransform(transforms(o), offset(o))))
      : null);
  // The pointer is captured on the editor surface, never on this grip. Check
  // committed frames so leaving a mask mid-drag cannot replace the active hit.
  const canRecover =
    interactive &&
    registered &&
    state.activeSide === side &&
    box &&
    selected.length === state.selection[side].length;
  const hidden = useHiddenLayers(editor, side, vector, registered && state.clipGarment, exposed);
  const showGrip =
    !!box &&
    (selected.every(
      (item) =>
        hidden.has(item) ||
        ((state.clipGarment || !!item.garmentPart) &&
          fullyClippedFrame(side, item.transform, vector, item.garmentPart, exposed)),
    ) ||
      (state.clipGarment &&
        !selected.some((item) => item.garmentPart) &&
        !onDecorationSurface(side, box.centerX, box.centerY, vector, undefined, exposed)) ||
      selected.some(
        (item) =>
          "imageEdit" in item &&
          item.imageEdit?.mask &&
          item.imageEdit.mask.type !== "rectangle" &&
          item.garmentPart &&
          !onDecorationSurface(
            side,
            box.centerX,
            box.centerY - offset(item),
            vector,
            item.garmentPart,
            exposed,
          ),
      ));
  const scaleX = size.width / doc.space.width,
    scaleY = size.height / doc.space.height;
  // Gesture math works on the displayed selection (including mixed selections).
  // Only canonical garment coordinates may enter the controller or its history.
  const projectFrames = (frames: Readonly<Record<string, Transform>>, direction: 1 | -1) =>
    hood !== "unfold"
      ? frames
      : Object.fromEntries(
          Object.entries(frames).map(([id, t]) => [
            id,
            shiftTransform(t, direction * offset(doc.objectsById[id]!)),
          ]),
        );
  const previewDisplay = (...args: Parameters<typeof controller.preview>) =>
    controller.preview(projectFrames(args[0], -1), args[1], args[2]);
  const selectedShape =
    state.selection[side].length === 1 && selected[0]?.kind === "shape" ? selected[0] : undefined;
  const liveShape =
    selectedShape &&
    state.vectorPreview?.id === selectedShape.id &&
    state.vectorPreview.kind === "shape"
      ? state.vectorPreview
      : selectedShape;
  const flush = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    const g = gesture.current,
      point = sample.current;
    sample.current = null;
    if (!g || !point || controller.getGesture()?.id !== g.id) return;
    const p = clientToPreview(point, g.rect, doc.space),
      dx = p.x - g.start.x,
      dy = p.y - g.start.y;
    if (typeof g.operation === "object") {
      if (selectedShape)
        controller.previewShape(selectedShape.id, {
          geometry: dragShapeHandle(selectedShape.geometry, g.operation, { x: dx, y: dy }),
        });
      return;
    }
    if (g.operation === "rotate") {
      if (p.x === g.box.centerX && p.y === g.box.centerY) return;
      g.rotationPoint = point;
      const last = controller.getSnapshot().rotationPreview;
      const { transforms, preview } = rotateSelection(
        g.before,
        g.box,
        g.start,
        p,
        last?.snapped ? last.frame.rotationDeg : null,
        rotationSnap && !point.bypass,
      );
      previewDisplay(transforms, g.id, preview);
      return;
    }
    if (dx === 0 && dy === 0) {
      g.lines = noSnapLines;
      host.current?.removeAttribute("data-snap-x");
      host.current?.removeAttribute("data-snap-y");
      host.current?.removeAttribute("data-smart-x");
      host.current?.removeAttribute("data-smart-y");
      previewDisplay(g.before, g.id);
      return;
    }
    if (g.operation !== "move") {
      previewDisplay(resizeSelection(g.before, g.box, g.operation, { x: dx, y: dy }), g.id);
      return;
    }
    let delta = { x: dx, y: dy };
    if (g.grid && !point.bypass) {
      const snapped = magneticMove({ x: g.box.centerX, y: g.box.centerY }, delta, g.grid, g.lines, {
        grid: Boolean(snapStep),
        garment: smartAlignment ? center : undefined,
      });
      g.lines = snapped.lines;
      delta = snapped.delta;
    } else g.lines = noSnapLines;
    host.current?.toggleAttribute("data-snap-x", g.lines.x !== null);
    host.current?.toggleAttribute("data-snap-y", g.lines.y !== null);
    host.current?.toggleAttribute(
      "data-smart-x",
      smartAlignment === true && g.lines.x === center.x,
    );
    host.current?.toggleAttribute(
      "data-smart-y",
      smartAlignment === true && g.lines.y === center.y,
    );
    previewDisplay(
      Object.fromEntries(
        Object.entries(g.before).map(([id, t]) => [
          id,
          { ...t, centerX: t.centerX + delta.x, centerY: t.centerY + delta.y },
        ]),
      ),
      g.id,
    );
  };
  const bypassRotation = (bypass: boolean) => {
    const g = gesture.current;
    if (!rotationSnap || g?.operation !== "rotate" || controller.getGesture()?.id !== g.id) return;
    const point = sample.current ?? g.rotationPoint;
    if (!point || point.bypass === bypass) return;
    sample.current = { ...point, bypass };
    flush();
  };
  const start = (
    event: PointerEvent,
    id?: string,
    operation: "move" | "rotate" | ResizeHandle | ShapeHandle = "move",
  ) => {
    if (
      !interactive ||
      event.button !== 0 ||
      !event.isPrimary ||
      pending.current ||
      gesture.current
    )
      return;
    const rect = host.current!.getBoundingClientRect();
    const hit = clientToPreview({ x: event.clientX, y: event.clientY }, rect, doc.space);
    const owned = selected.some(
      (o) =>
        withinFrame(o.transform, hit) &&
        (!vector ||
          !o.garmentPart ||
          onDecorationSurface(side, hit.x, hit.y, true, o.garmentPart, exposed)),
    );
    const additive = event.shiftKey || event.metaKey || event.ctrlKey;
    pending.current = {
      intent: pressIntent(event, owned ? host.current! : undefined),
      id,
      additive,
      operation,
      move: !id || (!additive && (owned || !state.selection[side].length)),
      revision: state.project.revision,
      selection: state.selection[side],
      start: {
        pointerId: event.pointerId,
        clientX: event.clientX,
        clientY: event.clientY,
        timeStamp: event.timeStamp,
      },
    };
    event.preventDefault();
    host.current!.focus({ preventScroll: true });
    host.current!.setPointerCapture(event.pointerId);
  };
  const resolvePress = (event: PointerEvent, released: boolean) => {
    const press = pending.current;
    if (!press || event.pointerId !== press.intent.pointer) return;
    const moved = press.intent.cross(event.clientX, event.clientY);
    if (!released && !moved) return;
    const { id, operation, start: origin } = press;
    const click = press.intent.click;
    press.intent.end();
    pending.current = null;
    const now = controller.getSnapshot();
    if (press.revision !== now.project.revision || press.selection !== now.selection[side]) return;
    if (click && id) {
      const previous = lastTextPress.current;
      if (doc.objectsById[id]?.kind === "text" && !press.additive) {
        if (
          previous?.id === id &&
          event.timeStamp - previous.time < 400 &&
          Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 7
        ) {
          lastTextPress.current = null;
          controller.beginTextEdit(id);
          return;
        }
        lastTextPress.current = { id, time: event.timeStamp, x: event.clientX, y: event.clientY };
      } else lastTextPress.current = null;
      controller.select(side, [id], press.additive);
      return;
    }
    lastTextPress.current = null;
    if (!moved || !press.move) return;
    if (id && !press.selection.length) controller.select(side, [id]);
    else if (now.activeSide !== side) controller.setSide(side);
    if (!controller.begin(typeof operation === "object" ? selectedShape?.id : undefined)) return;
    host.current?.removeAttribute("data-snap-x");
    host.current?.removeAttribute("data-snap-y");
    host.current?.removeAttribute("data-smart-x");
    host.current?.removeAttribute("data-smart-y");
    event.preventDefault();
    host.current!.focus({ preventScroll: true });
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    sample.current = null;
    const before = projectFrames(controller.getGesture()!.before, 1),
      rect = host.current!.getBoundingClientRect();
    gesture.current = {
      id: controller.getGesture()!.id,
      pointer: event.pointerId,
      startedAt: origin.timeStamp,
      start: clientToPreview({ x: origin.clientX, y: origin.clientY }, rect, doc.space),
      before,
      box: !id && box ? box : selectionFrame(Object.values(before)),
      operation,
      rect,
      grid:
        (snapStep || smartAlignment) && operation === "move"
          ? registerGrid(
              rect,
              host.current!.closest(".ds-layout")!.getBoundingClientRect(),
              doc.space,
              snapStep ?? 1,
            )
          : undefined,
      lines: noSnapLines,
    };
  };
  const pointerGesture = (event: PointerEvent) => {
    const active = gesture.current;
    // A mouse or pen can reuse its pointer ID after cancellation.
    return active?.pointer === event.pointerId && event.timeStamp >= active.startedAt
      ? active
      : null;
  };
  const cancel = (event: PointerEvent) => {
    if (pending.current?.intent.pointer === event.pointerId) {
      pending.current.intent.end();
      pending.current = null;
    }
    const active = pointerGesture(event);
    if (!active) return;
    gesture.current = null;
    sample.current = null;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (active.id === controller.getGesture()?.id) controller.cancel();
  };
  return (
    <div
      ref={host}
      className="ds-editor-surface"
      dir="ltr"
      tabIndex={interactive ? 0 : -1}
      role="group"
      aria-label={`${copy.editor.surface}: ${copy.workspace[side]}`}
      data-editor-side={side}
      data-revision={state.project.revision}
      data-selected={state.selection[side].join(",")}
      data-interactive={interactive}
      onKeyDown={(event) => {
        if (event.key === "Alt") bypassRotation(true);
      }}
      onKeyUp={(event) => {
        if (event.key === "Alt") bypassRotation(false);
      }}
      data-transforming={
        (smartAlignment || snapStep) &&
        side === state.activeSide &&
        Object.keys(state.transient).length > 0
          ? true
          : undefined
      }
      onPointerMove={(event) => {
        resolvePress(event, false);
        if (!pointerGesture(event)) return;
        sample.current = { x: event.clientX, y: event.clientY, bypass: event.altKey };
        if (!frame.current) frame.current = requestAnimationFrame(flush);
      }}
      onPointerUp={(event) => {
        resolvePress(event, true);
        const active = pointerGesture(event);
        if (!active) return;
        sample.current = { x: event.clientX, y: event.clientY, bypass: event.altKey };
        flush();
        gesture.current = null;
        controller.finish(active.id);
        if (host.current?.hasPointerCapture(event.pointerId))
          host.current.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={(event) => {
        if (
          event.target === event.currentTarget &&
          !event.currentTarget.hasPointerCapture(event.pointerId)
        )
          cancel(event);
      }}
    >
      <div
        className="ds-artwork-render"
        aria-hidden="true"
        data-compact-plane={!expanded}
        data-mask-active={state.clipGarment}
        style={{
          ...(expanded && {
            left: -expanded.originX / stageScale,
            top: -expanded.originY / stageScale,
            width: stageWidth,
            height: stageHeight,
            transformOrigin: "top left",
            transform: `scale(${1 / stageScale})`,
          }),
          maskImage:
            state.clipGarment && !exposed ? `url("${mask}")` : "linear-gradient(white, white)",
          maskMode: "alpha",
          maskSize:
            expanded && state.clipGarment && !exposed
              ? `${size.width * stageScale}px ${size.height * stageScale}px`
              : "100% 100%",
          maskPosition:
            expanded && state.clipGarment && !exposed
              ? `${expanded.originX}px ${expanded.originY}px`
              : "0 0",
          maskRepeat: "no-repeat",
        }}
      >
        {size.width > 0 && (
          <Stage
            width={stageWidth}
            height={stageHeight}
            x={expanded?.originX ?? 0}
            y={expanded?.originY ?? 0}
            scaleX={expanded ? scaleX * stageScale : stageWidth / doc.space.width}
            scaleY={expanded ? scaleY * stageScale : stageHeight / doc.space.height}
            listening={false}
          >
            <Layer ref={layer} listening={false} imageSmoothingEnabled>
              {incoming.map((part) =>
                restrictPaint(
                  part.object,
                  part.object.id + part.sourceEdge,
                  <ProjectedFragment key={part.object.id + part.sourceEdge} part={part}>
                    {paint(part.object, part.transform)}
                  </ProjectedFragment>,
                ),
              )}
              {doc.layerOrder.map((id) => {
                const object = doc.objectsById[id]!;
                if (!object.visible) return null;
                const artwork = paint(object, transforms(object));
                const parts = outgoing.get(id);
                return restrictPaint(
                  object,
                  id,
                  parts ? (
                    <SourceRemainder key={id} parts={parts}>
                      {artwork}
                    </SourceRemainder>
                  ) : (
                    artwork
                  ),
                );
              })}
            </Layer>
          </Stage>
        )}
      </div>
      {canRecover && box && !editing && (
        <MoveGrip
          originX={viewportFrame?.originX}
          originY={viewportFrame?.originY}
          x={box.centerX * scaleX}
          y={box.centerY * scaleY}
          zoom={zoom}
          clipped={showGrip}
          label={garmentLabels[locale].move}
          onStart={(event) => start(event, undefined, "move")}
          onRecover={() => controller.recoverSelection()}
        />
      )}
      <SurfaceHits
        side={side}
        clipped={!exposed && registered && state.clipGarment}
        vector={vector}
      >
        {interactive && (
          <FragmentHits parts={incoming} side={side} editor={editor} copy={copy} locale={locale} />
        )}
        {interactive &&
          doc.layerOrder.map((id) => {
            const object = doc.objectsById[id]!,
              t = transforms(object);
            if (!object.visible || object.locked || coveredByHood(side, hood, object)) return null;
            const name =
              copy.editor.select +
              ": " +
              (object.customName
                ? object.name
                : object.kind === "artwork"
                  ? (editor.catalog.artworks.find((a) => a.id === object.artwork.id)?.name[
                      locale
                    ] ?? object.name)
                  : object.kind === "shape" || object.kind === "sticker"
                    ? vectorName(object, locale)
                    : object.name);
            const mask =
              object.kind === "image" || object.kind === "artwork"
                ? object.imageEdit?.mask
                : undefined;
            const hit = (fragment = false) => {
              const clipId = maskNamespace + "-" + id + (fragment ? "-hood" : "");
              return (
                <button
                  key={id}
                  type="button"
                  className="ds-object-hit"
                  aria-hidden={fragment || undefined}
                  tabIndex={fragment ? -1 : undefined}
                  aria-label={name}
                  aria-pressed={state.selection[side].includes(id)}
                  data-object-id={fragment ? undefined : id}
                  data-garment-part={object.garmentPart}
                  data-transform={JSON.stringify(object.transform)}
                  style={{
                    left: `${(t.centerX / doc.space.width) * 100}%`,
                    top: `${(t.centerY / doc.space.height) * 100}%`,
                    width: t.width * scaleX,
                    height: t.height * scaleY,
                    clipPath: mask ? "url(#" + clipId + ")" : undefined,
                    pointerEvents: hidden.has(object) || !object.opacity ? "none" : undefined,
                    transform:
                      `translate(-50%, -50%) rotate(${t.rotationDeg}deg)` +
                      (mask ? ` scale(${t.flipX ? -1 : 1},${t.flipY ? -1 : 1})` : ""),
                  }}
                  onPointerDown={(event) => start(event, id)}
                  onClick={(event) => {
                    if (event.detail === 0) {
                      controller.select(side, [id], event.shiftKey);
                    }
                  }}
                >
                  {mask && (
                    <svg className="ds-edge-clip-def" aria-hidden="true" width="0" height="0">
                      <defs>
                        <clipPath id={clipId} clipPathUnits="objectBoundingBox">
                          <path d={imageMaskPath(mask)} transform="scale(.01)" clipRule="evenodd" />
                        </clipPath>
                      </defs>
                    </svg>
                  )}
                </button>
              );
            };
            if (!vector || (!object.garmentPart && !(exposed && state.clipGarment))) return hit();
            return projectedParts(hood, object.garmentPart, t).map((part, i) => (
              <SurfaceHits
                key={id + ":" + i}
                side={side}
                part={part}
                exposed={exposed}
                offset={hoodOffset(hood, part)}
                vector
                clipped
              >
                {hit(i > 0)}
              </SurfaceHits>
            ));
          })}
      </SurfaceHits>
      {interactive && box && state.activeSide === side && (
        <div
          key={selected.map((object) => object.id).join(",")}
          className="ds-selection-box"
          data-rotation-snapped={rotation?.snapped}
          style={
            {
              "--ds-handle-unit": `${100 / zoom}px`,
              "--ds-rotation-offset": `${(-rotationHandleOffset * 100) / zoom}px`,
              "--ds-frame-width": `${box.width * scaleX}px`,
              "--ds-frame-height": `${box.height * scaleY}px`,
              left: box.centerX * scaleX,
              top: box.centerY * scaleY,
              width: "var(--ds-frame-width)",
              height: "var(--ds-frame-height)",
              transform: `translate(-50%, -50%) rotate(${box.rotationDeg}deg)`,
            } as CSSProperties
          }
        >
          {([...resizeHandles, "rotate"] as const)
            .filter((handle) => handle === "rotate" || box.independent || handle.length === 2)
            .map((handle) => (
              <button
                key={handle}
                className="ds-transform-handle"
                data-handle={handle}
                type="button"
                tabIndex={-1}
                aria-label={handle === "rotate" ? copy.editor.rotate : copy.editor.handles[handle]}
                style={
                  handle === "rotate"
                    ? undefined
                    : {
                        left: `${(handleDirections[handle][0] + 1) * 50}%`,
                        top: `${(handleDirections[handle][1] + 1) * 50}%`,
                        cursor: resizeCursor(handle, box.rotationDeg),
                      }
                }
                onPointerDown={(event) => start(event, undefined, handle)}
              />
            ))}
          {liveShape &&
            shapeHandles(
              liveShape,
              (box.width * scaleX * zoom) / 100,
              (box.height * scaleY * zoom) / 100,
            ).map((handle) => {
              const label =
                handle.property === "radius" &&
                "corners" in liveShape.geometry &&
                liveShape.geometry.corners
                  ? copy.vectors.cornerNames[handle.corner]!
                  : copy.vectors[handle.property];
              return (
                <span
                  key={handle.property + handle.corner}
                  className="ds-geometry-anchor"
                  style={
                    {
                      left: `${handle.position.x * 100}%`,
                      top: `${handle.position.y * 100}%`,
                      "--ds-grip-x": handle.inset.x,
                      "--ds-grip-y": handle.inset.y,
                      "--ds-leader-length": Math.hypot(handle.inset.x, handle.inset.y),
                      "--ds-leader-angle": `${Math.atan2(handle.inset.y, handle.inset.x)}rad`,
                    } as CSSProperties
                  }
                >
                  <button
                    type="button"
                    className="ds-transform-handle ds-geometry-handle"
                    tabIndex={-1}
                    data-geometry={handle.property}
                    data-corner={handle.corner}
                    aria-label={label}
                    data-tooltip={label}
                    onPointerDown={(event) => start(event, undefined, handle)}
                  />
                </span>
              );
            })}
        </div>
      )}
      {smartAlignment && interactive && side === state.activeSide && (
        <>
          <i
            aria-hidden="true"
            className="ds-center-guide ds-center-guide-x"
            style={{ left: center.x * scaleX, width: 100 / zoom }}
          />
          <i
            aria-hidden="true"
            className="ds-center-guide ds-center-guide-y"
            style={{ top: center.y * scaleY, height: 100 / zoom }}
          />
        </>
      )}
      {box && snapStep && interactive && side === state.activeSide && (
        <i
          aria-hidden="true"
          className="ds-snap-marker"
          style={{
            left: box.centerX * scaleX,
            top: box.centerY * scaleY,
            transform: `translate(-50%,-50%) scale(${100 / zoom})`,
          }}
        />
      )}
      {interactive &&
        side === state.activeSide &&
        state.selection[side].map((id) => {
          const object = doc.objectsById[id];
          if (!wrapToolsAvailable || !object?.visible || !object.seamWrap) return null;
          const t = shiftTransform(transforms(object), offset(object));
          const p = apply(objectToDocument({ ...t, flipX: false, flipY: false }), {
            x: 0.28,
            y: -0.5,
          });
          return (
            <span
              key={id}
              className="ds-selected-wrap"
              role="img"
              data-tooltip={copy.seams.enabled}
              aria-label={copy.seams.enabled}
              data-wrap-source={id}
              style={{
                left: p.x * scaleX,
                top: p.y * scaleY,
                transform: "scale(" + 100 / zoom + ") translate(-50%,-125%)",
              }}
            >
              <StudioIcon name="seamWrap" />
            </span>
          );
        })}
      {interactive && editing?.kind === "text" && (
        <NativeTextEditor
          key={"editing-" + editing.id}
          host={host}
          object={editing}
          offset={offset(editing)}
          editor={editor}
          copy={copy}
          locale={locale}
        />
      )}
      {fonts.error && interactive && (
        <div className="ds-render-error ds-font-error" role="alert">
          {copy.textEditing.fontError}{" "}
          <button type="button" onClick={fonts.retry}>
            {copy.textEditing.retry}
          </button>
        </div>
      )}
      {fonts.layoutError && interactive && (
        <div className="ds-render-error ds-text-layout-error" role="alert">
          {copy.textEditing.layoutError}
        </div>
      )}
      {failed && (
        <span className="ds-render-error" role="alert" dir={locale === "ar" ? "rtl" : "ltr"}>
          {copy.editor.renderError}
        </span>
      )}
    </div>
  );
}
