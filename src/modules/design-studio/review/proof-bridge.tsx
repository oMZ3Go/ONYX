import { drawLiftedHood } from "../editor/hood-paint";
import { fitOpenedBack, hoodScale, hoodLift } from "../editor/hood-view";
import { useLayoutEffect, useRef } from "react";
import { garmentDelta, garmentMotion } from "./garment-motion";
import type { ViewMode } from "../types";

// While the full-resolution proof is being validated, borrow only the two
// painted planes from the mounted workspace. Never copy controls or guides.
// This short-lived canvas is display-only and is never read back or exported.
export function ProofBridge({ view, onReady }: { view: ViewMode; onReady: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = ref.current!;
    const root = host.closest(".ds-page");
    if (!root) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const items = Array.from(host.querySelectorAll("canvas")).map((canvas) => {
      const source = root.querySelector<HTMLElement>(
        '.ds-garments [data-side="' + canvas.dataset.cut + '"] .ds-garment-image',
      );
      const garment = source?.querySelector("img");
      const art = source?.querySelector<HTMLCanvasElement>(".ds-artwork-render canvas");
      const ctx = canvas.getContext("2d");
      if (!garment?.naturalWidth || !ctx) return;
      const frame = garment.getBoundingClientRect();
      const plane = art?.getBoundingClientRect();
      const dest = canvas.getBoundingClientRect();
      if (!frame.width || !dest.width) return;
      // Rasterize once at most half the registered source resolution per face.
      canvas.width = Math.min(887, Math.ceil(dest.width * devicePixelRatio));
      canvas.height = Math.round(canvas.width / 2);
      const hood = source?.querySelector<HTMLImageElement>(".ds-lifted-hood img");
      let start = frame;
      if (hood?.naturalWidth) {
        ctx.scale(canvas.width / 1774, canvas.height / 887);
        fitOpenedBack(ctx);
        drawLiftedHood(ctx, hood);
        start = new DOMRect(
          frame.x - (frame.width / hoodScale - frame.width) / 2,
          frame.y - (hoodLift * frame.height) / 887,
          frame.width / hoodScale,
          frame.height / hoodScale,
        );
      }
      const width = hood?.naturalWidth ? 1774 : canvas.width;
      ctx.drawImage(garment, 0, 0, width, width / 2);
      ctx.globalCompositeOperation = "source-atop";
      const scale = width / frame.width;
      if (art?.width && plane?.width)
        ctx.drawImage(
          art,
          (plane.left - frame.left) * scale,
          (plane.top - frame.top) * scale,
          plane.width * scale,
          plane.height * scale,
        );
      return canvas.animate(
        [
          { transform: garmentDelta(start, dest), opacity: 1 },
          { transform: "none", opacity: 1 },
        ],
        { ...garmentMotion, duration: reduced ? 0 : garmentMotion.duration },
      );
    });
    let active = true;
    if (items.every(Boolean)) host.dataset.painted = "true";
    void Promise.allSettled(items.map((item) => item?.finished)).then(() => {
      if (active) onReady();
    });
    const resized = () => {
      items.forEach((item) => item?.cancel());
    };
    window.addEventListener("resize", resized, { once: true });
    return () => {
      window.removeEventListener("resize", resized);
      active = false;
      items.forEach((item) => item?.cancel());
      delete host.dataset.painted;
    };
  }, [view, onReady]);
  return (
    <div ref={ref} className="ds-proof-bridge" aria-hidden="true">
      {(["front", "back"] as const).map((side) =>
        view === side || view === "both" ? (
          <canvas key={side} data-cut={side} width={2} height={1} />
        ) : null,
      )}
    </div>
  );
}
