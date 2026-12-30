/** Trackpads report small pixel deltas, mice may report lines or pages. */
export function wheelFactor(
  e: Pick<WheelEvent, "deltaY" | "deltaMode" | "ctrlKey">,
  height: number,
) {
  const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1);
  return Math.exp(-Math.max(-0.6, Math.min(0.6, pixels * (e.ctrlKey ? 0.009 : 0.003))));
}
export function localWheel(e: WheelEvent, rect: DOMRect) {
  return (
    !e.metaKey &&
    !!e.deltaY &&
    e.clientX >= rect.left &&
    e.clientX < rect.right &&
    e.clientY >= rect.top &&
    e.clientY < rect.bottom
  );
}
