import { useEffect, useMemo, useState } from "react";
import { Shape } from "react-konva";
import type { EditorProject, TextObject, Transform } from "./document";
import { loadTextFont, textFontReady, verifiedTextFont } from "./text-fonts";
import { textSettings } from "./text-model";
import { availableTextLayout, drawText } from "./text-layout";

/** Plan original and projected text together. Wrapped strips share the source's layout. */
export function useSurfaceFonts(p: EditorProject) {
  const needs = useMemo(() => {
    const plan = new Map<
      string,
      {
        id: string;
        style: "normal" | "italic";
        sample: string;
        verified: boolean;
        objects: TextObject[];
      }
    >();
    for (const doc of Object.values(p.sides))
      for (const o of Object.values(doc.objectsById)) {
        if (o.kind !== "text" || !o.visible) continue;
        const sample = /\p{Script_Extensions=Arabic}/u.test(o.text) ? "ع" : "A";
        const key = o.fontId + "." + o.style + "." + sample;
        if (!plan.has(key))
          plan.set(key, {
            id: o.fontId,
            style: o.style,
            sample,
            verified: verifiedTextFont(p, o.fontId),
            objects: [],
          });
        plan.get(key)!.objects.push(o);
      }
    return [...plan.values()];
  }, [p]);
  const [error, setError] = useState(false),
    [layoutError, setLayoutError] = useState(false),
    [revision, retry] = useState(0),
    [, redraw] = useState(0);
  useEffect(() => {
    let current = true;
    const missing = needs.filter((n) => n.verified && !textFontReady(n.id, n.style, n.sample));
    void Promise.allSettled(missing.map((n) => loadTextFont(n.id, n.style, n.sample))).then(
      (results) => {
        if (current) {
          setError(needs.some((n) => !n.verified) || results.some((r) => r.status === "rejected"));
          setLayoutError(
            needs.some(
              (n) =>
                n.verified &&
                textFontReady(n.id, n.style, n.sample) &&
                n.objects.some((o) => !availableTextLayout(textSettings(o))),
            ),
          );
          if (missing.length) redraw((i) => i + 1);
        }
      },
    );
    return () => {
      current = false;
    };
  }, [needs, revision]);
  return {
    error,
    layoutError,
    retry: () => retry((i) => i + 1),
    ready: (o: TextObject) =>
      needs.some((n) => n.id === o.fontId && n.verified) &&
      textFontReady(o.fontId, o.style, o.text),
  };
}
export function TextPaint({
  object,
  transform,
  appearance,
}: {
  object: TextObject;
  transform: Transform;
  appearance?: { fill?: string; strokeInk?: string; shadowInk?: string };
}) {
  const settings = textSettings(object),
    layout = availableTextLayout(settings);
  if (!layout) return null;
  const paint = appearance
    ? {
        ...settings,
        fill: appearance.fill ?? settings.fill,
        stroke:
          appearance.strokeInk && settings.stroke
            ? { ...settings.stroke, color: appearance.strokeInk }
            : settings.stroke,
        shadow:
          appearance.shadowInk && settings.shadow
            ? { ...settings.shadow, color: appearance.shadowInk }
            : settings.shadow,
      }
    : settings;
  // Historical documents may contain explicit frames shorter than newly measured glyphs.
  const scale = Math.min(transform.width / layout.width, transform.height / layout.height);
  return (
    <Shape
      x={transform.centerX}
      y={transform.centerY}
      offsetX={layout.width / 2}
      offsetY={transform.height / scale / 2}
      rotation={transform.rotationDeg}
      scaleX={scale * (transform.flipX ? -1 : 1)}
      scaleY={scale * (transform.flipY ? -1 : 1)}
      opacity={object.opacity}
      listening={false}
      perfectDrawEnabled={false}
      sceneFunc={(ctx) => drawText(ctx._context, paint, layout)}
    />
  );
}
