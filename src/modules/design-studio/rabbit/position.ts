type Box = Pick<DOMRectReadOnly, "top" | "bottom" | "left" | "right">;
const area = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
export function placement(
  target: Box | null,
  width: number,
  height: number,
  viewport: Box,
  rtl: boolean,
  avoid: Box[] = [],
) {
  const v = viewport,
    gap = 12;
  const a = target ?? { left: v.left, right: v.right, top: v.top, bottom: v.top };
  const x = (a.left + a.right) / 2,
    y = (a.top + a.bottom) / 2;
  const candidates = [
    { side: "above", left: x - width / 2, top: a.top - height - gap },
    { side: "below", left: x - width / 2, top: a.bottom + gap },
    { side: "left", left: a.left - gap - width, top: y - height / 2 },
    { side: "right", left: a.right + gap, top: y - height / 2 },
  ];
  if (rtl) candidates.reverse();
  const ranked = candidates.map(({ left: l, top: t, side }) => {
    const left = clamp(l, v.left, v.right - width),
      top = clamp(t, v.top, v.bottom - height);
    const box = { left, top, right: left + width, bottom: top + height };
    const vertical = side === "above" || side === "below";
    const tip = vertical ? x - left : y - top;
    const length = vertical ? width : height;
    const clear =
      side === "above"
        ? box.bottom <= a.top - 8
        : side === "below"
          ? top >= a.bottom + 8
          : side === "left"
            ? box.right <= a.left - 8
            : left >= a.right + 8;
    const score =
      area(box, a) * 10000 +
      avoid.reduce((s, b) => s + area(box, b), 0) * 5 +
      Math.abs(left - l) +
      Math.abs(top - t) +
      (clear ? 0 : 100);
    return {
      left,
      top,
      side,
      tip: clamp(tip, 14, length - 14),
      pointer: clear && tip >= 0 && tip <= length,
      score,
    };
  });
  return ranked.sort((a, b) => a.score - b.score)[0]!;
}

export function positionHint(hint: HTMLElement, anchor: HTMLElement | null) {
  const viewport = window.visualViewport;
  const style = getComputedStyle(hint);
  const inset = (s: string) => parseFloat(style.getPropertyValue("--safe-" + s)) || 0;
  const x = viewport?.offsetLeft ?? 0,
    y = viewport?.offsetTop ?? 0;
  const bounds = {
    left: x + 9 + inset("left"),
    right: x + (viewport?.width ?? innerWidth) - 9 - inset("right"),
    top: y + 9 + inset("top"),
    bottom: y + (viewport?.height ?? innerHeight) - 9 - inset("bottom"),
  };
  hint.style.maxWidth = Math.min(272, bounds.right - bounds.left) + "px";
  const obstacles = Array.from(
    document.querySelectorAll(
      ".ds-header,.ds-conversation,.ds-fold,.ds-workflow,.ds-command-bank,.ds-context-toolbar,.ds-mobile-commands,.ds-rabbit-return,.ds-panel-heading,.ds-canvas-controls,.ds-creation-bar,.ds-mobile-sheet header,.ds-panel-host",
    ),
  )
    .filter((el) => el.getClientRects().length && !el.contains(anchor))
    .map((el) => el.getBoundingClientRect());
  const p = placement(
    anchor?.getBoundingClientRect() ?? null,
    hint.offsetWidth,
    hint.offsetHeight,
    bounds,
    style.direction === "rtl",
    obstacles,
  );
  hint.style.left = p.left + "px";
  hint.style.top = p.top + "px";
  hint.style.setProperty("--tip", p.tip + "px");
  hint.dataset.side = p.pointer ? p.side : "none";
}
