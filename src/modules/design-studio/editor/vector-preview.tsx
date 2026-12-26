import { useId } from "react";
import { shapeCatalog, stickerDefinition, type ShapeType } from "./vector-catalog";
import {
  defaultShape,
  defaultSticker,
  type ShapeCreationPaint,
  type ShapeObject,
  type StickerObject,
} from "./vector-model";
import { strokeDash, vectorDrawing } from "./vector-paths";
type PreviewProps = (
  | ({ kind: "shape"; type: ShapeType } & ShapeCreationPaint)
  | { kind: "sticker"; id: string; colors?: readonly string[] }
  | { object: ShapeObject | StickerObject }
) & { className?: string; title?: string };

export function VectorPreview(props: PreviewProps) {
  const object =
    "object" in props
      ? props.object
      : props.kind === "shape"
        ? defaultShape(props.type, props)
        : { ...defaultSticker(props.id), ...(props.colors ? { colors: props.colors } : {}) };
  const drawing = vectorDrawing(object),
    [x, y, w, h] = drawing.box;
  const t = "object" in props ? props.object.transform : null;
  const size =
    object.kind === "shape"
      ? shapeCatalog.find((s) => s.type === object.geometry.type)!.size
      : stickerDefinition(object.sticker.id).viewBox.slice(2);
  const width = t?.width ?? size[0]!,
    height = t?.height ?? size[1]!;
  const angle = ((t?.rotationDeg ?? 0) * Math.PI) / 180;
  const filterId = useId(),
    shadow = drawing.shadow;
  const blur = shadow ? shadow.blur * 0.5 * Math.min(width / w, height / h) : 0;
  const boxWidth = Math.abs(Math.cos(angle)) * width + Math.abs(Math.sin(angle)) * height;
  const boxHeight = Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * height;
  return (
    <svg
      className={props.className}
      viewBox={[-boxWidth / 2, -boxHeight / 2, boxWidth, boxHeight].join(" ")}
      aria-hidden={props.title ? undefined : true}
      aria-label={props.title}
      role={props.title ? "img" : undefined}
      focusable="false"
    >
      {shadow && (
        <defs>
          <filter
            id={filterId}
            filterUnits="userSpaceOnUse"
            x={x}
            y={y}
            width={w}
            height={h}
            colorInterpolationFilters="sRGB"
          >
            <feDropShadow
              dx={shadow.offsetX}
              dy={shadow.offsetY}
              stdDeviation={`${(blur * w) / width} ${(blur * h) / height}`}
              floodColor={shadow.color}
              floodOpacity={shadow.opacity}
            />
          </filter>
        </defs>
      )}
      <g
        opacity={"object" in props ? props.object.opacity : 1}
        filter={shadow ? `url(#${filterId})` : undefined}
        transform={`rotate(${t?.rotationDeg ?? 0}) scale(${t?.flipX ? -1 : 1} ${t?.flipY ? -1 : 1}) translate(${-width / 2} ${-height / 2}) scale(${width / w} ${height / h}) translate(${-x} ${-y})`}
      >
        {drawing.paths.map((path, i) => {
          const placement = path.stroke?.alignment;
          const aligned = placement && placement !== "center";
          const clip = filterId + "-ink-" + i;
          return (
            <g key={i}>
              {aligned && (
                <>
                  <defs>
                    <clipPath id={clip}>
                      <path
                        clipRule="evenodd"
                        d={
                          path.d +
                          (placement === "outer"
                            ? " M" + x + " " + y + " h" + w + " v" + h + " h" + -w + "z"
                            : "")
                        }
                      />
                    </clipPath>
                  </defs>
                  {path.fill && (
                    <path
                      d={path.d}
                      fillRule="evenodd"
                      fill={path.fill.color}
                      fillOpacity={path.fill.opacity}
                    />
                  )}
                </>
              )}
              <path
                clipPath={aligned ? "url(#" + clip + ")" : undefined}
                d={path.d}
                fillRule="evenodd"
                fill={aligned ? "none" : (path.fill?.color ?? "none")}
                fillOpacity={path.fill?.opacity}
                stroke={path.stroke?.color}
                strokeOpacity={path.stroke?.opacity}
                strokeWidth={path.stroke ? path.stroke.width * (aligned ? 2 : 1) : undefined}
                strokeLinecap={path.stroke?.style === "dot" ? "round" : path.stroke?.cap}
                strokeLinejoin={path.stroke?.join}
                strokeMiterlimit={2}
                strokeDasharray={path.stroke ? strokeDash(path.stroke).join(" ") : undefined}
              />
            </g>
          );
        })}
      </g>
    </svg>
  );
}
