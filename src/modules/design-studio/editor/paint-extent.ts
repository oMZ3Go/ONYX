import { bounds } from "./controller";
import type { SideDocument, Transform } from "./document";

type Transforms = Readonly<Record<string, Transform>>;
const none: Transforms = {};
const extents = new WeakMap<SideDocument, { transient: Transforms; expanded: boolean }>();
/** The camera and renderer share one allocation decision per immutable side and live gesture. */
export function needsViewportPaint(doc: SideDocument, transient: Transforms = none) {
  const previous = extents.get(doc);
  if (previous?.transient === transient) return previous.expanded;
  const expanded = doc.layerOrder.some((id) => {
    const object = doc.objectsById[id]!;
    if (!object.visible) return false;
    // Text layout includes glyph bearings, stroke and shadow in this frame.
    const b = bounds([transient[id] ?? object.transform]);
    return b.left < 0 || b.top < 0 || b.right > doc.space.width || b.bottom > doc.space.height;
  });
  extents.set(doc, { transient, expanded });
  return expanded;
}
