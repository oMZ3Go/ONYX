import { useId, type ReactNode } from "react";
import type { Side } from "../types";
import { silhouetteOutline } from "./edge-profile";
import profile from "./hoodie-surfaces.json";

export function decorationMask(side: Side, original: string) {
  const path = "/images/design-studio/hoodies/";
  const name = "hoodie-black-" + side + ".png";
  return original === path + name ? path + "surfaces/" + name : original;
}

/** CSS masks affect paint, while SVG clip paths also exclude invisible pointer targets. */
export function SurfaceHits({
  side,
  clipped,
  children,
}: {
  side: Side;
  clipped: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const shape = silhouetteOutline(side) + (side === "front" ? " " + profile.frontOpening : "");
  return (
    <>
      {clipped && (
        <svg aria-hidden="true" className="ds-edge-clip-def" width="0" height="0">
          <defs>
            <clipPath id={id} clipPathUnits="objectBoundingBox">
              <path
                transform={`scale(${1 / profile.width} ${1 / profile.height})`}
                d={shape}
                clipRule="evenodd"
              />
            </clipPath>
          </defs>
        </svg>
      )}
      <div
        className="ds-surface-hits"
        style={clipped ? { clipPath: "url(#" + id + ")" } : undefined}
      >
        {children}
      </div>
    </>
  );
}
