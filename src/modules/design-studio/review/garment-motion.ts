// Both directions use CSS screen coordinates. Never transfer either camera
// to the document or resample the editor's editable artwork.
export const garmentMotion = { duration: 360, easing: "cubic-bezier(.2,.72,.23,1)" };
export function garmentDelta(from: DOMRect, to: DOMRect) {
  const dx = from.x + from.width / 2 - to.x - to.width / 2;
  const dy = from.y + from.height / 2 - to.y - to.height / 2;
  return `translate(${dx}px,${dy}px) scale(${from.width / to.width})`;
}

const transitions = new WeakMap<Element, () => void>();
export function cancelReturn(root: Element) {
  transitions.get(root)?.();
}

function aperture(rect: DOMRect, radius: string) {
  return `inset(${rect.top}px ${innerWidth - rect.right}px ${innerHeight - rect.bottom}px ${rect.left}px round ${radius})`;
}

// Capture geometry in layout cleanup, before React detaches Review. The
// Studio is still mounted and gets its final bounds in the same commit.
export function returnToStudio(preview: HTMLElement) {
  const root = preview.closest<HTMLElement>(".ds-page");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  if (!root || motion.matches || document.hidden) return;
  const images = Array.from(preview.querySelectorAll<HTMLImageElement>("figure img"));
  const sources = images
    .map((img) => ({
      side: img.closest("figure")?.dataset.faceProof,
      source: img as HTMLImageElement | HTMLCanvasElement,
      box: img.getBoundingClientRect(),
    }))
    .filter((x) => x.box.width && x.source instanceof HTMLImageElement && x.source.naturalWidth);
  const bridge = preview.parentElement?.querySelector<HTMLElement>(
    ".ds-proof-bridge[data-painted=true]",
  );
  if (bridge) {
    sources.length = 0;
    for (const canvas of bridge.querySelectorAll("canvas"))
      sources.push({
        side: canvas.dataset.cut,
        source: canvas,
        box: canvas.getBoundingClientRect(),
      });
  }
  if (!sources.length) return;
  const start = aperture(preview.getBoundingClientRect(), getComputedStyle(preview).borderRadius);
  queueMicrotask(() => {
    if (!root.isConnected || root.dataset.review !== "false" || motion.matches) return;
    const viewport = root.querySelector<HTMLElement>(".ds-viewport");
    const targets = Array.from(root.querySelectorAll<HTMLElement>(".ds-garments .ds-garment-image"))
      .map((el) => ({
        side: el.closest<HTMLElement>("[data-side]")?.dataset.side,
        box: el.getBoundingClientRect(),
      }))
      .filter((t) => t.box.width);
    if (!viewport || !targets.length) return;
    cancelReturn(root);
    const layer = document.createElement("div");
    layer.className = "ds-return-bridge";
    layer.setAttribute("aria-hidden", "true");
    const tracks: Animation[] = [];
    const done = new AbortController();
    const finish = () => {
      if (done.signal.aborted) return;
      done.abort();
      transitions.delete(root);
      tracks.forEach((t) => t.cancel());
      layer.remove();
      delete root.dataset.returning;
    };
    const draw = (
      source: HTMLImageElement | HTMLCanvasElement,
      from: DOMRect,
      to: DOMRect,
      fade: "in" | "out" | "none",
    ) => {
      const canvas = document.createElement("canvas");
      canvas.width = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
      canvas.height = Math.round(canvas.width / 2);
      const ctx = canvas.getContext("2d");
      if (!ctx || !canvas.width) return;
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      Object.assign(canvas.style, {
        position: "absolute",
        left: to.x + "px",
        top: to.y + "px",
        width: to.width + "px",
        height: to.height + "px",
      });
      layer.append(canvas);
      tracks.push(
        canvas.animate(
          [
            { transform: garmentDelta(from, to), opacity: fade === "in" ? 0 : 1 },
            { transform: "none", opacity: fade === "out" ? 0 : 1 },
          ],
          { ...garmentMotion, fill: "both" },
        ),
      );
    };
    for (const item of sources) {
      const target = targets.find((t) => t.side === item.side);
      draw(item.source, item.box, (target ?? targets[0]!).box, target ? "none" : "out");
    }
    for (const target of targets) {
      if (sources.some((s) => s.side === target.side)) continue;
      const image = images.find((img) => img.closest("figure")?.dataset.faceProof === target.side);
      if (image?.naturalWidth) draw(image, sources[0]!.box, target.box, "in");
    }
    if (!layer.childElementCount) return;
    root.append(layer);
    root.dataset.returning = "true";
    const back = root.querySelector<HTMLElement>('.ds-garments [data-side="back"]');
    const proof = images.find((img) => img.closest("figure")?.dataset.faceProof === "back");
    if (
      back &&
      back.dataset.hoodView !== (proof?.closest("figure")?.dataset.hoodView ?? "natural")
    ) {
      const scene = root.querySelector(".ds-garment-scene");
      const timing = { duration: garmentMotion.duration, fill: "both" as const };
      if (scene) tracks.push(scene.animate([{ opacity: 0, offset: 0.65 }, { opacity: 1 }], timing));
      tracks.push(layer.animate([{ opacity: 1, offset: 0.65 }, { opacity: 0 }], timing));
    }
    transitions.set(root, finish);
    tracks.push(
      layer.animate(
        [{ clipPath: start }, { clipPath: aperture(viewport.getBoundingClientRect(), "0px") }],
        { ...garmentMotion, fill: "both" },
      ),
    );
    for (const event of ["resize", "pointerdown", "wheel", "keydown", "popstate", "pagehide"])
      window.addEventListener(event, finish, { once: true, signal: done.signal, capture: true });
    motion.addEventListener("change", finish, { signal: done.signal });
    void Promise.allSettled(tracks.map((track) => track.finished)).then(finish);
  });
}
