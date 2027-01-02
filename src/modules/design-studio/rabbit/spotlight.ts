import { clipped } from "./anchor";

// A viewport-sized, non-interactive mask exists only during the introduction.
// The persistent outline lives on the actual control and needs no render loop.
export function spotlight(host: HTMLElement, target: HTMLElement, signal: AbortSignal) {
  const page = host.closest(".ds-page");
  if (!page || signal.aborted || document.hidden) return;
  const frame = document.createElement("div");
  frame.className = "ds-tour-spotlight";
  frame.setAttribute("aria-hidden", "true");
  const hole = document.createElement("div");
  frame.append(hole);
  const scene = target.matches(".ds-model canvas,.ds-garment-image,.ds-viewport");
  const node = scene ? (page.querySelector<HTMLElement>(".ds-stage") ?? target) : target;
  let previous = "",
    raf = 0;
  function paint() {
    if (
      !node.isConnected ||
      !target.isConnected ||
      document.hidden ||
      document.querySelector("dialog:modal,.ds-mobile-menu:popover-open")
    )
      return false;
    const rect = clipped(node, false);
    if (!rect) return false;
    const bounds = node.getBoundingClientRect();
    const id = [rect.x, rect.y, rect.width, rect.height, bounds.width, bounds.height].join();
    if (previous === id) return true;
    previous = id;
    const css = getComputedStyle(node);
    if (css.visibility === "hidden" || css.display === "none") return false;
    let { x, y, width, height } = rect,
      angle = 0;
    const cut = Math.abs(width - bounds.width) > 0.5 || Math.abs(height - bounds.height) > 0.5;
    // The selection button can live below a rotated ancestor. Its DOMRect
    // encloses the rotation and is not the print's unrotated paint size.
    if (!cut && node.matches(".ds-object-hit,.ds-transform-handle,[data-grip]")) {
      let parent: HTMLElement | null = node;
      while (parent && parent !== page) {
        const { transform, rotate } = getComputedStyle(parent);
        if (transform !== "none") {
          const matrix = new DOMMatrixReadOnly(transform);
          angle += Math.atan2(matrix.b, matrix.a);
        }
        if (rotate.endsWith("deg")) angle += (parseFloat(rotate) * Math.PI) / 180;
        parent = parent.parentElement;
      }
      if (angle) {
        const aspect = node.offsetWidth / (node.offsetHeight || 1);
        const h = width / (Math.abs(Math.cos(angle)) * aspect + Math.abs(Math.sin(angle)));
        x += (width - h * aspect) / 2;
        y += (height - h) / 2;
        width = h * aspect;
        height = h;
      }
    }
    const radius = cut || scene ? "0px" : css.borderRadius;
    Object.assign(hole.style, {
      left: x + "px",
      top: y + "px",
      width: width + "px",
      height: height + "px",
      borderRadius: radius,
      transform: "rotate(" + angle + "rad)",
    });
    return true;
  }
  if (!paint()) return;
  host.before(frame);
  function close() {
    cancelAnimationFrame(raf);
    frame.remove();
    signal.removeEventListener("abort", close);
  }
  signal.addEventListener("abort", close, { once: true });
  const reduced =
    host.dataset.paused === "true" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fade = frame.animate(
    reduced
      ? [{ opacity: 0.34 }, { opacity: 0 }]
      : [
          { opacity: 0 },
          { opacity: 1, offset: 0.21 },
          { opacity: 0.93, offset: 0.41 },
          { opacity: 0 },
        ],
    { duration: reduced ? 440 : 1120, fill: "both", easing: "ease-out" },
  );
  fade.onfinish = close;
  function follow() {
    if (!frame.isConnected || !paint()) return close();
    raf = requestAnimationFrame(follow);
  }
  raf = requestAnimationFrame(follow);
}
