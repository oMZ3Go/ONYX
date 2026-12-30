import type { LiveViewer } from "../../../../vendor/onyx-v8/onyx";

// Fold accepts absolute degrees. Use one drag owner so that returning to the
// front also invalidates the previous pointer baseline, even before pointerup.
export function orbit(host: HTMLElement, view: LiveViewer) {
  let drag: { id: number; x: number; angle: number; width: number } | undefined;
  let angle = 0,
    raf = 0;
  const abort = new AbortController();
  const options = { signal: abort.signal, capture: true };
  const paint = (value: number) => {
    angle = value % 360;
    view.setAngle(angle);
    host.dataset.angle = String(Math.round(angle));
  };
  function release() {
    const id = drag?.id;
    drag = undefined;
    if (id !== undefined && host.hasPointerCapture(id)) host.releasePointerCapture(id);
    delete host.dataset.turning;
  }
  host.addEventListener(
    "pointerdown",
    (e) => {
      if (!e.isPrimary || e.button !== 0 || host.dataset.ready !== "true") return;
      e.stopPropagation();
      cancelAnimationFrame(raf);
      drag = { id: e.pointerId, x: e.clientX, angle, width: host.clientWidth };
      host.setPointerCapture(e.pointerId);
      host.dataset.turning = "";
    },
    options,
  );
  host.addEventListener(
    "pointermove",
    (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      paint(drag.angle - (360 * (e.clientX - drag.x)) / Math.max(1, drag.width));
    },
    options,
  );
  for (const name of ["pointercancel", "lostpointercapture", "pointerup"] as const)
    host.addEventListener(
      name,
      (e) => {
        if (drag?.id === e.pointerId) release();
      },
      options,
    );
  return {
    front(immediate: boolean) {
      cancelAnimationFrame(raf);
      release();
      const from = ((angle + 540) % 360) - 180;
      if (immediate || !from) return paint(0);
      const start = performance.now();
      function tick(time: number) {
        const t = Math.max(0, (time - start) / 270);
        if (t >= 1) return paint(0);
        paint(from * (1 - t) ** 3);
        raf = requestAnimationFrame(tick);
      }
      raf = requestAnimationFrame(tick);
    },
    dispose() {
      release();
      abort.abort();
      cancelAnimationFrame(raf);
    },
  };
}
