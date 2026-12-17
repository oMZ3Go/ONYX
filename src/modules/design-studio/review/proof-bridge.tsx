import { useLayoutEffect, useRef } from "react";
import type { ViewMode } from "../types";

// While the full-resolution proof is being validated, borrow only the two
// painted planes from the mounted workspace. Never copy controls or guides.
// This short-lived canvas is display-only and is never read back or exported.
export function ProofBridge({ view }: { view: ViewMode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = ref.current!;
    const root = host.closest(".ds-page");
    if (!root || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const items = Array.from(host.querySelectorAll("canvas")).map((canvas) => {
      const source = root.querySelector<HTMLElement>(
        '.ds-garments [data-side="' + canvas.dataset.cut + '"] .ds-garment-image',
      );
      const garment = source?.querySelector("img");
      const art = source?.querySelector<HTMLCanvasElement>(".ds-artwork-render canvas");
      const ctx = canvas.getContext("2d");
      if (!garment?.naturalWidth || !art?.width || !ctx) return;
      const frame = garment.getBoundingClientRect();
      const plane = art.getBoundingClientRect();
      const dest = canvas.getBoundingClientRect();
      if (!frame.width || !dest.width || !plane.width) return;
      // Rasterize once at most half the registered source resolution per face.
      canvas.width = Math.min(887, Math.ceil(dest.width * devicePixelRatio));
      canvas.height = Math.round(canvas.width / 2);
      ctx.drawImage(garment, 0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "source-atop";
      const scale = canvas.width / frame.width;
      ctx.drawImage(
        art,
        (plane.left - frame.left) * scale,
        (plane.top - frame.top) * scale,
        plane.width * scale,
        plane.height * scale,
      );
      const dx = frame.left + frame.width / 2 - dest.left - dest.width / 2;
      const dy = frame.top + frame.height / 2 - dest.top - dest.height / 2;
      // A deeply panned editor can be many screens away from the destination.
      // Keep that case local and let the settled garment fade into place.
      const close = Math.hypot(dx, dy) < dest.width && frame.width / dest.width < 1.6;
      return canvas.animate(
        [
          {
            transform: close
              ? "translate(" + dx + "px," + dy + "px) scale(" + frame.width / dest.width + ")"
              : "scale(.98)",
            opacity: close ? 1 : 0,
          },
          { transform: "none", opacity: 1 },
        ],
        { duration: 320, easing: "cubic-bezier(.2,.72,.23,1)" },
      );
    });
    if (items.every(Boolean)) host.dataset.painted = "true";
    return () => {
      items.forEach((item) => item?.cancel());
      delete host.dataset.painted;
    };
  }, [view]);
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
