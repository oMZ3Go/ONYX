import type { Transform } from "./document";
import { apply, inverse, objectToDocument, type Point } from "./coordinates";

export function withinFrame(t: Transform, point: Point) {
  const p = apply(inverse(objectToDocument(t)), point);
  return Math.abs(p.x) <= 0.5 && Math.abs(p.y) <= 0.5;
}

export function pressIntent(
  e: Pick<PointerEvent, "clientX" | "clientY" | "pointerType" | "pointerId">,
  feedback?: HTMLElement,
) {
  const touch = e.pointerType === "touch";
  let held = false,
    moved = false,
    ended = false;
  const hold = touch
    ? window.setTimeout(() => {
        held = true;
        feedback?.setAttribute("data-art-hold", "true");
      }, 240)
    : undefined;
  return {
    pointer: e.pointerId,
    get click() {
      return !ended && !held && !moved;
    },
    get held() {
      return held;
    },
    cross(x: number, y: number) {
      if (ended) return false;
      if (Math.hypot(x - e.clientX, y - e.clientY) >= (touch ? 7 : 3)) {
        moved = true;
        window.clearTimeout(hold);
      }
      return moved;
    },
    end() {
      ended = true;
      window.clearTimeout(hold);
      feedback?.removeAttribute("data-art-hold");
    },
  };
}
