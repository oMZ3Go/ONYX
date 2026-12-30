import { localWheel, wheelFactor } from "./wheel-zoom";
import type { EditorController } from "./editor/controller";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  boundCamera,
  panFrom,
  pinchFrom,
  zoomAt,
  type Camera,
  type CameraGeometry,
} from "./camera";
import { magneticPan } from "./grid";

type Point = { x: number; y: number };
type PointerSample = Point & { startedAt: number };
type Gesture = { camera: Camera; first: Point; second?: Point; viewportCenter: Point };

export function useCameraNavigation(
  viewport: RefObject<HTMLDivElement | null>,
  camera: Camera,
  geometry: CameraGeometry | null,
  onCamera: (camera: Camera) => void,
  // A read-only proof has a camera but no artwork gestures or selection.
  controller: EditorController | null,
  snap: boolean,
  editingText = false,
) {
  const [hand, setHand] = useState(false),
    [temporaryHand, setTemporaryHand] = useState(false);
  const [dragging, setDragging] = useState(false);

  const live = useRef(camera),
    navigating = useRef(false);
  useLayoutEffect(() => {
    if (!navigating.current) live.current = camera;
  }, [camera]);
  const constrain = useEffectEvent(() => {
    if (!geometry || navigating.current) return;
    const next = boundCamera(camera, geometry);
    if (next.zoom !== camera.zoom || next.x !== camera.x || next.y !== camera.y) onCamera(next);
  });
  useEffect(() => {
    constrain();
  }, [
    geometry?.width,
    geometry?.height,
    geometry?.contentWidth,
    geometry?.contentHeight,
    geometry?.maximum,
  ]);
  const currentGeometry = useEffectEvent(() => geometry);
  const canDrag = useEffectEvent(() => !controller || hand || temporaryHand);
  const snapEnabled = useEffectEvent(() => snap);
  const editing = useEffectEvent(() => editingText);
  const cancelArtwork = controller?.cancel ?? (() => {});
  const cancel = useEffectEvent(cancelArtwork);
  const commit = useEffectEvent((next: Camera) => {
    if (next.x !== camera.x || next.y !== camera.y || next.zoom !== camera.zoom) onCamera(next);
  });

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const points = new Map<number, PointerSample>();
    let original: ReturnType<EditorController["getSnapshot"]> | undefined;
    let gesture: Gesture | null = null,
      pendingPan = false,
      frame = 0,
      moved = false,
      pinched = false;
    // During pointer navigation only the composited transform changes.
    // The final camera re-enters React once at release, including a return to fit.
    const paint = (value: Camera) => {
      const scene = el.querySelector<HTMLElement>(".ds-zoom-content"),
        g = currentGeometry();
      if (!scene || !g) return;
      scene.style.transform =
        "translate(" +
        value.x +
        "px," +
        value.y +
        "px) scale(" +
        value.zoom / 100 +
        ") translate(" +
        -g.contentWidth / 2 +
        "px," +
        -g.contentHeight / 2 +
        "px)";
      el.dataset.zoom = String(value.zoom);
      el.dataset.panX = String(value.x);
      el.dataset.panY = String(value.y);
      if (!controller) scene.style.setProperty("--proof-stroke", 135 / value.zoom + "px");
    };
    const flush = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      if (navigating.current) paint(live.current);
      else commit(live.current);
    };
    const queue = (next: Camera) => {
      live.current = next;
      if (!frame) frame = requestAnimationFrame(flush);
    };
    const captureBasis = () => {
      const [first, second] = points.values();
      const rect = el.getBoundingClientRect();
      gesture = {
        camera: live.current,
        first: first!,
        second,
        viewportCenter: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      };
    };
    function notify(active: boolean) {
      if (!controller) return;
      document.dispatchEvent(new CustomEvent("onyx-camera-gesture", { detail: active }));
    }
    const down = (e: PointerEvent) => {
      if (editing()) return;
      const target = e.target instanceof Element ? e.target : null;
      if (
        target?.closest(
          "[data-editor-toolbar],[data-text-editing],dialog[open],textarea,input,select,[contenteditable=true]",
        )
      )
        return;
      if (e.button !== 0 || points.size >= 2) return;
      const artwork = target?.closest(
        ".ds-object-hit,.ds-logical-hit,.ds-transform-handle,.ds-selection-recovery,[data-seam-source]",
      );
      if (artwork && !canDrag() && e.pointerType !== "touch") return;
      if (!points.size) {
        original = e.pointerType === "touch" ? controller?.getSnapshot() : undefined;
        moved = false;
        pinched = false;
        pendingPan = false;
        gesture = null;
      }
      points.set(e.pointerId, { x: e.clientX, y: e.clientY, startedAt: e.timeStamp });
      if (!canDrag() && points.size === 1) {
        if (!artwork) {
          pendingPan = true;
          captureBasis();
        }
        return;
      }
      pendingPan = false;
      cancel();
      navigating.current = true;
      if (controller && !pinched && points.size === 2) {
        // A first pointer may have selected an object for dragging. A second
        // contact transfers ownership to the camera without keeping that pick.
        const current = controller.getSnapshot();
        if (original && original.project === current.project && original.view === current.view) {
          for (const side of ["front", "back"] as const) {
            if (current.selection[side] !== original.selection[side])
              controller.select(side, original.selection[side]);
          }
          if (controller.getSnapshot().activeSide !== original.activeSide)
            controller.setSide(original.activeSide);
        }
        original = undefined;
        notify(true);
      }
      pinched ||= points.size === 2;
      moved ||= pinched;
      captureBasis();
      for (const id of points.keys()) el.setPointerCapture(id);
      e.preventDefault();
      e.stopImmediatePropagation();
      setDragging(true);
    };
    const update = (e: PointerEvent) => {
      const previous = points.get(e.pointerId),
        g = currentGeometry();
      if (!previous || e.timeStamp < previous.startedAt) return;
      points.set(e.pointerId, { ...previous, x: e.clientX, y: e.clientY });
      if (!gesture || !g) return;
      const [first, second] = points.values();
      if (!first) return;
      if (pendingPan) {
        const threshold = e.pointerType === "touch" ? 6 : 4;
        if (Math.hypot(first.x - gesture.first.x, first.y - gesture.first.y) < threshold) return;
        pendingPan = false;
        cancel();
        navigating.current = true;
        el.setPointerCapture(e.pointerId);
        setDragging(true);
      }
      moved ||=
        Math.hypot(first.x - gesture.first.x, first.y - gesture.first.y) > 1 || Boolean(second);
      return second && gesture.second
        ? pinchFrom(
            gesture.camera,
            [gesture.first, gesture.second],
            [first, second],
            gesture.viewportCenter,
            g,
          )
        : panFrom(gesture.camera, gesture.first, first, g);
    };
    const move = (e: PointerEvent) => {
      const next = update(e);
      if (!next) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      queue(next);
    };
    const finish = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      if (pinched) {
        notify(false);
        pinched = false;
      }
      navigating.current = false;
      gesture = null;
      paint(live.current);
      commit(live.current);

      setDragging(false);
    };
    const up = (e: PointerEvent) => {
      const p = points.get(e.pointerId);
      if (
        !p ||
        e.timeStamp < p.startedAt ||
        (e.type === "lostpointercapture" && (e.target !== el || el.hasPointerCapture(e.pointerId)))
      )
        return;
      const next = e.type === "pointerup" && navigating.current ? update(e) : undefined;
      if (next) live.current = next;
      points.delete(e.pointerId);
      if (!points.size) original = undefined;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      if (!navigating.current) {
        pendingPan = false;
        gesture = null;
        return;
      }
      e.stopImmediatePropagation();
      if (points.size) {
        captureBasis();
        if (next) queue(next);
        return;
      }
      const g = currentGeometry();
      if (
        e.type === "pointerup" &&
        gesture &&
        g &&
        moved &&
        !pinched &&
        !e.altKey &&
        snapEnabled()
      ) {
        live.current = boundCamera(
          { ...live.current, ...magneticPan(live.current, gesture.camera, live.current.zoom) },
          g,
        );
      }
      finish();
    };
    const wheel = (e: WheelEvent) => {
      if (editing()) return;
      const rect = el.getBoundingClientRect();
      if (!localWheel(e, rect)) return;
      if (
        e.target instanceof Element &&
        e.target.closest("[data-text-editing],textarea,input,select,[contenteditable=true]")
      )
        return;
      const g = currentGeometry();
      if (!g) return;
      e.preventDefault();
      if (navigating.current) return;
      cancel();

      queue(
        zoomAt(
          live.current,
          live.current.zoom * wheelFactor(e, rect.height),
          { x: e.clientX - rect.x - rect.width / 2, y: e.clientY - rect.y - rect.height / 2 },
          g,
        ),
      );
    };
    const click = (e: MouseEvent) => {
      if (moved) {
        e.preventDefault();
        e.stopImmediatePropagation();
        moved = false;
      }
    };
    const key = (e: KeyboardEvent) => {
      if (!controller || editing() || e.isComposing) return;
      const target = e.target;
      if (
        e.code !== "Space" ||
        !el.matches(":hover") ||
        (target instanceof HTMLElement &&
          (target.isContentEditable || /INPUT|TEXTAREA|SELECT|BUTTON/.test(target.tagName)))
      )
        return;
      e.preventDefault();
      cancel();
      setTemporaryHand(true);
    };
    const keyup = (e: KeyboardEvent) => {
      if (e.code === "Space") setTemporaryHand(false);
    };
    const release = () => {
      const captured = [...points.keys()];
      points.clear();
      original = undefined;
      pendingPan = false;
      gesture = null;
      for (const id of captured) if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
      if (navigating.current) finish();
      setTemporaryHand(false);
      cancel();
    };
    const hidden = () => {
      if (document.hidden) release();
    };
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("pointermove", move, true);
    el.addEventListener("pointerup", up, true);
    el.addEventListener("pointercancel", up, true);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    el.addEventListener("lostpointercapture", up, true);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("click", click, true);
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", keyup);
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      cancelAnimationFrame(frame);
      if (pinched) {
        notify(false);
        pinched = false;
      }
      navigating.current = false;
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("pointermove", move, true);
      el.removeEventListener("pointerup", up, true);
      el.removeEventListener("pointercancel", up, true);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      el.removeEventListener("lostpointercapture", up, true);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("click", click, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [viewport, controller]);
  return {
    camera,
    hand,
    activeHand: hand || temporaryHand,
    dragging,
    toggleHand: () => {
      cancelArtwork();
      setHand(!hand);
    },
  };
}
