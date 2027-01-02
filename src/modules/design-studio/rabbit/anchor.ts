// Measure in layout viewport CSS pixels. The outline itself belongs to the
// live control, so it inherits the panel clip, rotation and editor zoom.
type Point = { x: number; y: number };
export type Placement = { current: (Point & { step?: string }) | null };
function viewport() {
  const v = window.visualViewport;
  const l = v?.offsetLeft ?? 0,
    t = v?.offsetTop ?? 0,
    w = v?.width ?? innerWidth,
    h = v?.height ?? innerHeight;
  return { l, t, w, h, r: l + w, b: t + h };
}
export function clipped(node: HTMLElement, reveal: boolean) {
  const view = viewport();
  let { l, t, r, b } = view;
  let parent = node.parentElement;
  while (parent && !parent.matches(".ds-page,body")) {
    const css = getComputedStyle(parent);
    if (css.overflowY !== "visible" || css.overflowX !== "visible") {
      const a = parent.getBoundingClientRect();
      if (css.overflowY !== "visible") {
        t = Math.max(t, a.top);
        b = Math.min(b, a.bottom);
        if (
          reveal &&
          parent.scrollHeight > parent.clientHeight + 1 &&
          /auto|scroll/.test(css.overflowY)
        ) {
          const bounds = node.getBoundingClientRect();
          if (bounds.top < t + 4 || bounds.bottom > b - 4)
            parent.scrollTop += bounds.top - t - (b - t - bounds.height) / 2;
        }
      }
      if (css.overflowX !== "visible") {
        l = Math.max(l, a.left);
        r = Math.min(r, a.right);
      }
    }
    parent = parent.parentElement;
  }
  const rect = node.getBoundingClientRect();
  l = Math.max(l, rect.left);
  r = Math.min(r, rect.right);
  t = Math.max(t, rect.top);
  b = Math.min(b, rect.bottom);
  if (r - l < 2 || b - t < 2) return;
  return new DOMRect(l, t, r - l, b - t);
}
export function findTarget(selector: string, reveal = false) {
  for (const query of selector.split(",")) {
    for (const node of document.querySelectorAll<HTMLElement>(query.trim())) {
      if (
        node.closest("[inert],[hidden]") ||
        node.matches(":disabled") ||
        !node.checkVisibility({ checkVisibilityCSS: true })
      )
        continue;
      const b = clipped(node, reveal);
      if (!b) continue;
      const hit = document
        .elementsFromPoint(b.left + b.width / 2, b.top + b.height / 2)
        .find((e) => !e.closest(".ds-rabbit-wrap"));
      if (!hit) continue;
      if (
        node.contains(hit) ||
        hit.closest("label")?.contains(node) ||
        hit.contains(node) ||
        (node.matches(".ds-object-hit,.ds-garment-image,.ds-stage,.ds-viewport,.ds-model canvas") &&
          hit.closest(".ds-stage,.ds-model") &&
          !hit.closest("dialog,.ds-panel-host"))
      )
        return node;
    }
  }
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));
function setPosition(host: HTMLElement, p: Point) {
  const left = Math.round(p.x) + "px",
    top = Math.round(p.y) + "px";
  if (host.style.left !== left) host.style.setProperty("left", left, "important");
  if (host.style.top !== top) host.style.setProperty("top", top, "important");
}
export function dragPanel(el: HTMLElement, saved: Placement, signal: AbortSignal) {
  let start: Point | undefined,
    id = -1;
  const host = el.parentElement!;
  el.addEventListener(
    "pointerdown",
    (e) => {
      if (
        !e.isPrimary ||
        e.button !== 0 ||
        (e.target as Element).closest("button,input,.ds-tour-list")
      )
        return;
      const b = el.getBoundingClientRect();
      start = { x: e.clientX - b.x, y: e.clientY - b.y };
      id = e.pointerId;
      el.setPointerCapture(id);
      host.dataset.dragging = "true";
      setPosition(host, b);
      e.preventDefault();
      e.stopPropagation();
    },
    { signal },
  );
  el.addEventListener(
    "pointermove",
    (e) => {
      if (!start || id !== e.pointerId) return;
      const { l, t, r, b } = viewport();
      const x = clamp(e.clientX - start.x, l + 6, r - el.offsetWidth - 6);
      const y = clamp(
        e.clientY - start.y,
        t + 6 + Number(el.dataset.rise ?? 0),
        b - el.offsetHeight - Number(el.dataset.foot ?? 0) - 6,
      );
      saved.current = { x, y, step: el.dataset.step };
      setPosition(host, saved.current);
    },
    { signal },
  );
  // A fast touch drag can otherwise make Chromium consume the next tap
  // as a fling stop. Keep native scrolling for the lesson index and tools.
  el.addEventListener(
    "touchmove",
    (e) => {
      if (start && e.cancelable) e.preventDefault();
    },
    { passive: false, signal },
  );
  const release = (e?: Event) => {
    if (e instanceof PointerEvent && e.pointerId !== id) return;
    if (start) host.dataset.released = String(performance.now());
    start = undefined;
    delete host.dataset.dragging;
  };
  el.addEventListener("lostpointercapture", release, { signal });
  signal.addEventListener("abort", release, { once: true });
}
// Preserve the original continuous outline. The lower arc and the portrait
// share a center. Keep the extra portion inside the viewport during drags.
function silhouette(el: HTMLElement, w: number, h: number, plain: boolean) {
  const host = el.parentElement!,
    short = w < 425;
  const diameter = plain
    ? 0
    : short
      ? Math.min(Math.floor((h - 44) / 1.27), Math.round(w * 0.32), 120)
      : Math.min(206, h + 12);
  const r = diameter / 2,
    bottom = plain ? 0 : Math.round(r * (short ? 0.36 : 0.3));
  const cy = h + bottom - r - 1,
    corner = plain ? 16 : 21;
  const join = r + 1 + Math.sqrt(Math.max(0, r * r - (h - 1 - cy) ** 2));
  const start = plain || short ? corner : r + 1;
  const outline = [
    "M",
    start,
    1,
    "H",
    w - corner,
    "Q",
    w - 1,
    1,
    w - 1,
    corner,
    "V",
    h - corner,
    "Q",
    w - 1,
    h - 1,
    w - corner,
    h - 1,
    ...(plain
      ? ["H", corner, "Q", 1, h - 1, 1, h - corner, "V", corner]
      : ["H", join, "A", r, r, 0, 0, 1, 1, cy, ...(short ? ["V", corner] : [])]),
    "Q",
    1,
    1,
    start,
    1,
    "Z",
  ].join(" ");
  const path = el.querySelector("path[data-silhouette]")!;
  if (path.getAttribute("d") !== outline) {
    path.setAttribute("d", outline);
    el.style.setProperty("--shape", 'path("' + outline + '")');
    el.style.setProperty("--foot", bottom + "px");
    el.style.setProperty("--bar", el.querySelector("header")!.offsetHeight + "px");
  }
  // The lens shows both resting paws. Only ear tips extend above the circle.
  // Reserve that space even when a user drags against the viewport edge.
  const rise = plain ? 0 : Math.ceil(Math.max(0, (diameter - 4) * 0.968 - cy));
  el.dataset.rise = String(rise);
  if (!plain) {
    host.style.setProperty("--portrait", diameter - 4 + "px");
    host.style.setProperty("--actor-y", cy - r + 2 + "px");
  }
  el.dataset.foot = String(bottom);
  return bottom;
}
export function positionCard(
  el: HTMLElement,
  target: HTMLElement | undefined,
  saved: Placement,
  expanded: boolean,
  center: boolean,
) {
  const host = el.parentElement!,
    { w: vw, h: vh, l, t, r, b } = viewport();
  if (host.dataset.dragging) return;
  const w = el.offsetWidth,
    mini = el.dataset.small === "true",
    height = el.offsetHeight,
    h = height + silhouette(el, w, height, mini || expanded);
  const rise = Number(el.dataset.rise ?? 0),
    minY = t + 6 + rise,
    maxY = b - h - 6;
  const restrict = (p: Point) => ({ x: clamp(p.x, l + 6, r - w - 6), y: clamp(p.y, minY, maxY) });
  const box = target && clipped(target, false);
  const isCanvas = target?.matches(".ds-stage,.ds-garment-image,.ds-viewport,.ds-model canvas");
  const stage = isCanvas ? document.querySelector(".ds-stage")?.getBoundingClientRect() : null;
  const out = stage ?? box;
  const mid = { x: l + (vw - w) / 2, y: t + (vh - h) / 2 };
  const manual = saved.current?.step === el.dataset.step ? saved.current : null;
  let p = restrict(expanded ? mid : (manual ?? (center ? mid : { x: mid.x, y: maxY - 65 })));
  if (out && !center && !expanded && !manual) {
    const gesture = target?.matches(".ds-object-hit,.ds-transform-handle,[data-grip]");
    const padding = gesture ? 38 : 14;
    const cx = out.x + out.width / 2,
      cy = out.y + out.height / 2;
    const halfX = isCanvas ? Math.min(165, out.width * 0.3) : out.width / 2;
    const halfY = isCanvas ? Math.min(92, out.height * 0.29) : out.height / 2;
    const hit = (q: Point) =>
      Math.max(0, Math.min(q.x + w, cx + halfX + padding) - Math.max(q.x, cx - halfX - padding)) *
      Math.max(
        0,
        Math.min(q.y + h, cy + halfY + padding) - Math.max(q.y - rise, cy - halfY - padding),
      );
    const onRight = { x: cx + halfX + padding + 3, y: cy - h / 2 };
    const onLeft = { x: cx - halfX - w - padding - 3, y: onRight.y };
    const above = { x: cx - w / 2, y: cy - halfY - padding - h };
    const below = { x: above.x, y: cy + halfY + padding + rise };
    const horizontal = cx < l + vw / 2 ? [onRight, onLeft] : [onLeft, onRight];
    const vertical = cy > t + vh / 2 ? [above, below] : [below, above];
    const candidates = (w < 430 ? [...vertical, ...horizontal] : [...horizontal, ...vertical]).map(
      restrict,
    );
    p = candidates.reduce((best, c) => (hit(c) < hit(best) ? c : best), candidates[0]!);
  }
  // The target's physical side never depends on the reading direction.
  if (!expanded && !mini && (box || center)) {
    const x = box ? box.left + box.width / 2 : l + vw / 2;
    const offset = x - l - vw / 2;
    const facing =
      center || !box || Math.abs(offset) < vw * 0.055 ? "center" : offset > 0 ? "right" : "left";
    const side =
      facing !== "center"
        ? facing
        : x > p.x + w * 0.58
          ? "right"
          : x < p.x + w * 0.42
            ? "left"
            : host.dataset.side || "left";
    if (host.dataset.facing !== facing) host.dataset.facing = facing;
    if (host.dataset.side !== side) {
      if (
        host.dataset.side &&
        host.dataset.paused !== "true" &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        for (const node of host.querySelectorAll(".ds-fold-frame,.ds-tour-copy,.ds-tour footer")) {
          node.animate(
            [
              { opacity: 0.15, transform: "translateX(" + (side === "right" ? -10 : 10) + "px)" },
              { opacity: 1, transform: "translateX(0)" },
            ],
            { duration: 245, easing: "ease-out" },
          );
        }
      }
      host.dataset.side = side;
    }
  }
  setPosition(host, p);
  host.dataset.placed = "true";
}
