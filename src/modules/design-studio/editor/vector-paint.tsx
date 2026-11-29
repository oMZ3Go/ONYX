import { useMemo } from "react";
import { Shape } from "react-konva";
import type { Transform } from "./document";
import type { ShapeObject, StickerObject } from "./vector-model";
import { vectorDrawing } from "./vector-paths";
import { drawVector } from "./vector-render";

export function VectorPaint({
  object,
  transform: t,
}: {
  object: ShapeObject | StickerObject;
  transform: Transform;
}) {
  const drawing = useMemo(() => vectorDrawing(object), [object]);
  const identity = useMemo(() => JSON.stringify(["vector", drawing]), [drawing]);
  return (
    <Shape
      x={t.centerX}
      y={t.centerY}
      offsetX={t.width / 2}
      offsetY={t.height / 2}
      scaleX={t.flipX ? -1 : 1}
      scaleY={t.flipY ? -1 : 1}
      rotation={t.rotationDeg}
      opacity={object.opacity}
      listening={false}
      perfectDrawEnabled={false}
      sceneFunc={(context) => drawVector(context._context, drawing, identity, t.width, t.height)}
    />
  );
}
