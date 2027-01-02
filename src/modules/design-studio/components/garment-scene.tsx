import { useHoodFold } from "./hood-fold";
import { hoodLift, workingBack, workingHood } from "../editor/hood-view";
import { garmentOutlinePath, exposedOutline, unfoldedOutline } from "../editor/vector-hoodie";
import { useLayoutEffect, useRef, useState } from "react";
import { GarmentImage } from "./garment-image";
import { useStudioGuides } from "../use-studio-guides";
import { silhouetteOutline } from "../editor/edge-profile";
import { vectorRegistration } from "../editor/garment-parts";

import { hasSeamRegistration } from "../editor/seam-mapping";
import { SurfaceBoundary } from "../editor/surface-boundary";
import type { Editor } from "../editor/use-editor";
import type { Camera } from "../camera";
import { artworkViewport, fitViewport } from "../viewport";
import type { AvailableVariant, LocalizedStudioProps, ViewMode } from "../types";

/** Local crossfade: both image groups stay in the canvas stacking context. */
export function GarmentScene({
  editor,
  resizingColumns,
  interactive,
  concealed,
  snapStep,
  view,
  variant,
  viewport,
  captions,
  focus,
  compact,
  camera,
  locale,
  copy,
}: LocalizedStudioProps & {
  editor: Editor;
  resizingColumns: boolean;
  interactive: boolean;
  concealed?: boolean;
  snapStep?: number;
  view: ViewMode;
  variant: AvailableVariant;
  viewport: { width: number; height: number } | null;
  captions: boolean;
  focus: boolean;
  compact: boolean;
  camera: Camera;
}) {
  const { zoom } = camera;
  const [guides] = useStudioGuides();
  const [transition, setTransition] = useState<{ view: ViewMode; previous: ViewMode | null }>({
    view,
    previous: null,
  });
  if (transition.view !== view) setTransition({ view, previous: transition.view });
  const scene = useRef<HTMLDivElement>(null);
  const { garment, sides } = editor.state.project;
  const look = [garment.color, sides.front.layerOrder.length, sides.back.layerOrder.length].join(
    "-",
  );
  const lastLook = useRef(look);
  useLayoutEffect(() => {
    if (lastLook.current === look) return;
    lastLook.current = look;
    if (
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.motionPaused === "true"
    )
      return;
    const highlights = Array.from(
      scene.current!.querySelectorAll(".ds-garments .ds-garment-image"),
      (image) =>
        image.animate(
          [
            { filter: "brightness(1)" },
            { filter: "brightness(1.075)", offset: 0.34 },
            { filter: "brightness(1)" },
          ],
          { duration: 270, easing: "ease-out" },
        ),
    );
    return () => highlights.forEach((a) => a.cancel());
  }, [look]);
  useLayoutEffect(() => {
    const element = scene.current!;
    const incoming = element.querySelector<HTMLElement>(".ds-garments")!;
    const outgoing = element.querySelector<HTMLElement>(".ds-garments-exit");
    if (!outgoing) return;
    const style = getComputedStyle(element);
    const time = style.getPropertyValue("--ds-reveal").trim();
    const duration = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : parseFloat(time) * (time.endsWith("ms") ? 1 : 1000);
    const options = {
      duration,
      easing: style.getPropertyValue("--ds-ease").trim(),
      fill: "both" as const,
    };
    const enter = incoming.animate([{ opacity: 0 }, { opacity: 1 }], options);
    const exit = outgoing.animate([{ opacity: 1 }, { opacity: 0 }], options);
    let current = true;
    void Promise.all([enter.finished, exit.finished])
      .then(() => {
        if (current) setTransition({ view, previous: null });
      })
      .catch(() => {});
    return () => {
      current = false;
      enter.cancel();
      exit.cancel();
    };
  }, [view, transition.previous]);

  const fold = useHoodFold(editor, !concealed && view !== "front", guides.outline);
  const group = (mode: ViewMode, exiting: boolean) => {
    const sides = mode === "both" ? (["front", "back"] as const) : [mode];
    const stacked = Boolean(
      focus && viewport && viewport.height > viewport.width && sides.length > 1,
    );
    const hood = fold.display;
    const unfolded = mode !== "front" && hood === "unfold";
    const fitted = viewport
      ? fitViewport(
          viewport.width,
          viewport.height,
          sides.map((side) => variant.mockups[side]),
          { captions, stacked, focus, compact, unfolded },
        )
      : null;
    return (
      <div
        key={`${exiting ? "exit" : "current"}-${mode}`}
        className={exiting ? "ds-garments-exit" : "ds-garments"}
        data-view={mode}
        data-stacked={stacked}
        data-captions={captions}
        data-clipped={editor.state.clipGarment}
        aria-hidden={exiting || undefined}
        inert={exiting || undefined}
        style={{
          width: exiting ? fitted?.width : undefined,
          gap: stacked ? fitted?.gap : undefined,
        }}
      >
        {sides.map((side, index) => (
          <figure
            key={side}
            className="ds-garment"
            data-side={side}
            data-hood-view={side === "back" ? hood : undefined}
            style={
              stacked && fitted
                ? {
                    width: fitted.mockups[index]!.width,
                  }
                : { flex: variant.mockups[side].width / variant.mockups[side].height }
            }
          >
            <span className="ds-garment-light" aria-hidden="true" />
            <div className="ds-garment-image">
              <GarmentImage
                asset={
                  side === "back" && hood !== "natural"
                    ? { ...variant.mockups.back, originalSrc: workingBack(garment.color) }
                    : variant.mockups[side]
                }
                highResolution={focus || zoom > 100}
                renderedWidth={
                  ((((fitted?.imageHeight ?? 200) * variant.mockups[side].width) /
                    variant.mockups[side].height) *
                    zoom) /
                  100
                }
                alt={exiting ? "" : `${copy.workspace[side]} - ${variant.name[locale]}`}
              />
              {side === "back" && unfolded && (
                <div
                  className="ds-lifted-hood"
                  aria-hidden="true"
                  style={{ transform: "translateY(" + (-hoodLift / 887) * 100 + "%)" }}
                >
                  <GarmentImage
                    asset={{ ...variant.mockups.back, originalSrc: workingHood(garment.color) }}
                    highResolution
                    renderedWidth={1774}
                    alt=""
                  />
                </div>
              )}
              {guides.outline && hasSeamRegistration(editor.state.project) && (
                <svg
                  aria-hidden="true"
                  className="ds-hoodie-outline"
                  data-outline-side={side}
                  viewBox="0 0 1774 887"
                  preserveAspectRatio="none"
                >
                  <path
                    d={
                      editor.state.project.garment.registration === vectorRegistration
                        ? side === "back" && hood !== "natural"
                          ? unfolded
                            ? unfoldedOutline
                            : exposedOutline
                          : garmentOutlinePath(side)
                        : silhouetteOutline(side)
                    }
                    fill="none"
                    stroke="currentColor"
                    strokeLinejoin="round"
                    strokeWidth={`calc(var(--ds-outline-weight, 1.35px) * ${100 / zoom})`}
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
              )}
              <SurfaceBoundary
                resizingColumns={resizingColumns}
                snapStep={snapStep}
                smartAlignment={guides.smart}
                rotationSnap={guides.rotation}
                maskSrc={variant.mockups[side].originalSrc}
                viewportFrame={
                  fitted && viewport ? artworkViewport(viewport, fitted, index, camera) : undefined
                }
                editor={
                  side === "back" && hood !== editor.state.hoodView
                    ? { ...editor, state: { ...editor.state, hoodView: hood } }
                    : editor
                }
                side={side}
                interactive={interactive && !exiting && !(side === "back" && fold.moving)}
                zoom={zoom}
                locale={locale}
                copy={copy}
              />
              {side === "back" && !exiting && fold.overlay}
            </div>
            <figcaption>{copy.workspace[side]}</figcaption>
          </figure>
        ))}
      </div>
    );
  };
  return (
    <div ref={scene} className="ds-garment-scene">
      {transition.previous && group(transition.previous, true)}
      {group(view, false)}
    </div>
  );
}
