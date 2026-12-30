import { HoodToggle } from "../components/hood-view-menu";
import { hoodLift, hoodScale, type HoodView } from "../editor/hood-view";
import Image from "next/image";
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { boundCamera, initialCamera, zoomAt } from "../camera";
import { useCameraNavigation } from "../use-camera-navigation";
import type { EditorProject } from "../editor/document";
import { silhouetteOutline } from "../editor/edge-profile";
import { vectorRegistration } from "../editor/garment-parts";
import { garmentOutlinePath, unfoldedOutline, exposedOutline } from "../editor/vector-hoodie";
import type { LocalizedStudioProps, Side, ViewMode } from "../types";
import { StudioIcon } from "../components/studio-icon";
import { cancelReturn, returnToStudio } from "./garment-motion";
import { ProofBridge } from "./proof-bridge";
import { reviewCopy } from "./copy";
import type { Proof } from "./use-review-proof";

const sides = ["front", "back"] as const;
type Props = LocalizedStudioProps & {
  view: ViewMode;
  setView: (view: ViewMode) => void;
  proof?: Proof;
  retry: () => void;
  name: string;
  garment: EditorProject["garment"];
  print: string;
  inspect: () => void;
};

type PreviewBox = {
  width: number;
  height: number;
  fitWidth: number;
  fitHeight: number;
  dx: number;
  dy: number;
};

function layout(box: PreviewBox, both: boolean) {
  const { fitWidth: width, fitHeight: height } = box;
  const stacked = both && width < 2 * height;
  const columns = both && !stacked ? 2 : 1,
    rows = stacked ? 2 : 1;
  const unit = Math.max(
    0,
    Math.min((width - 12 * (columns - 1)) / columns, ((height - 12 * (rows - 1)) * 2) / rows),
  );
  return {
    stacked,
    geometry: {
      width: box.width,
      height: box.height,
      contentWidth: unit * columns + 12 * (columns - 1),
      contentHeight: (unit * rows) / 2 + 12 * (rows - 1),
      minimum: 100,
      maximum: 500,
    },
  };
}

export function ReviewStage({
  view,
  setView,
  proof,
  retry,
  name,
  locale,
  copy,
  garment,
  print,
  inspect,
}: Props) {
  const w = copy.workspace,
    r = reviewCopy[locale];
  const [entry] = useState(view);
  const [hood, setHood] = useState<HoodView>("natural");
  const [inspection, setInspection] = useState<{ mode: HoodView; src: string; proof: Proof }>();
  const request = useRef(0);
  const inspectMode = (mode: HoodView) => {
    const token = ++request.current;
    setHood(mode);
    if (mode === "natural" || !proof?.inspectBack) return;
    void proof
      .inspectBack(mode)
      .then((src) => {
        if (token === request.current) setInspection({ mode, src, proof });
      })
      .catch(() => {
        if (token === request.current) setHood("natural");
      });
  };
  const working =
    hood !== "natural" && inspection?.mode === hood && inspection.proof === proof
      ? inspection
      : undefined;
  const [painted, setPainted] = useState(false);
  const [arrived, setArrived] = useState(false);
  const [switched, setSwitched] = useState(false);
  const settle = useCallback(() => setArrived(true), []);
  const [outline, setOutline] = useState(false);
  const [camera, setCamera] = useState(initialCamera);
  const [box, setBox] = useState({ width: 0, height: 0, fitWidth: 0, fitHeight: 0, dx: 0, dy: 0 });
  const preview = useRef<HTMLDivElement>(null);
  const fitArea = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = preview.current!;
    const fit = fitArea.current!;
    const root = el.closest(".ds-page");
    if (root) cancelReturn(root);
    const measure = () => {
      // Only the resting scale needs clearance for the floating controls.
      // Keep the zoom anchor and pan bounds on the full panel, even after rotation.
      const bounds = el.getBoundingClientRect();
      const safe = fit.getBoundingClientRect();

      setBox({
        width: el.clientWidth,
        height: el.clientHeight,
        fitWidth: fit.clientWidth,
        fitHeight: fit.clientHeight,
        dx: safe.left + safe.width / 2 - bounds.left - bounds.width / 2,
        dy: safe.top + safe.height / 2 - bounds.top - bounds.height / 2,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    observer.observe(fit);
    return () => {
      observer.disconnect();
      returnToStudio(el);
    };
  }, []);
  const { geometry: g, stacked } = layout(box, view === "both");
  const { dragging } = useCameraNavigation(
    preview,
    camera,
    g,
    setCamera,
    null,
    false,
    !proof?.urls,
  );
  const fit = () => setCamera(initialCamera);
  const zoom = (factor: number) =>
    setCamera((current) => zoomAt(current, current.zoom * factor, { x: box.dx, y: box.dy }, g));
  const change = (side: ViewMode) => {
    if (side !== view) setSwitched(true);
    setView(side);
    fit();
    setArrived(true);
    setPainted(true);
  };
  const entryVisible =
    view === entry && (!arrived || !painted) && (!proof || proof.urls) && camera === initialCamera;
  // Fit is offset by the floating tools. Scale that initial offset around
  // the full viewport origin so the point under a pinch or wheel stays put.
  const sceneCenter = boundCamera(
    {
      zoom: camera.zoom,
      x: camera.x + (box.dx * camera.zoom) / 100,
      y: camera.y + (box.dy * camera.zoom) / 100,
    },
    g,
  );
  const scene = {
    width: g.contentWidth,
    height: g.contentHeight,
    "--proof-stroke": 135 / camera.zoom + "px",
    transform:
      "translate(" +
      sceneCenter.x +
      "px," +
      sceneCenter.y +
      "px) scale(" +
      camera.zoom / 100 +
      ") translate(-50%,-50%)",
  } as CSSProperties;
  const issue = proof?.issues[0];

  return (
    <section
      className="ds-review-stage"
      aria-label={w.preview}
      data-view={view}
      data-color={garment.color ?? "black"}
    >
      <div className="ds-proof-tools">
        {issue ? (
          <div className="ds-review-issues">
            <button type="button" data-level={issue.level} aria-haspopup="dialog" onClick={inspect}>
              <StudioIcon name="notice" />
              <span>{r.inspect}</span> ({proof.issues.length})
              <span className="ds-accessible-help">{r[issue.code]}</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            aria-haspopup="dialog"
            className="ds-proof-mark"
            onClick={inspect}
            aria-label={r.overview + " · " + print}
            title={r.overview}
          >
            <StudioIcon name="layers" />
            <span>{print}</span>
            <StudioIcon name="chevron" />
          </button>
        )}
        <div role="group" dir="ltr" aria-label={w.zoom}>
          {view !== "front" &&
            garment.registration === vectorRegistration &&
            proof?.inspectBack && (
              <HoodToggle review ar={locale === "ar"} value={hood} onChange={inspectMode} />
            )}
          <button
            type="button"
            title={r.outline}
            aria-label={r.outline}
            aria-pressed={outline}
            onClick={() => setOutline(!outline)}
          >
            <StudioIcon name="garmentOutline" />
          </button>
          <button
            type="button"
            title={w.zoomOut}
            aria-label={w.zoomOut}
            disabled={camera.zoom <= g.minimum}
            onClick={() => zoom(0.8)}
          >
            <StudioIcon name="minus" />
          </button>
          <button type="button" title={w.fit} aria-label={w.fit} onClick={fit}>
            <StudioIcon name="fit" />
          </button>
          <button
            type="button"
            title={w.zoomIn}
            aria-label={w.zoomIn}
            disabled={camera.zoom >= g.maximum || !proof?.urls}
            onClick={() => zoom(1.25)}
          >
            <StudioIcon name="plus" />
          </button>
        </div>
      </div>
      <div className="ds-review-fit" ref={fitArea} aria-hidden="true" />
      <div className="ds-review-window" data-stacked={stacked}>
        <div
          className="ds-review-preview"
          dir="ltr"
          ref={preview}
          aria-busy={!proof}
          tabIndex={0}
          role="group"
          aria-label={w.preview}
          data-dragging={dragging}
          data-zoom={camera.zoom}
          data-pan-x={camera.x}
          data-pan-y={camera.y}
          onKeyDown={(event) => {
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            switch (event.key) {
              case "ArrowLeft":
              case "ArrowRight":
                change(view === "front" ? "back" : "front");
                break;
              case "+":
              case "=":
                zoom(1.25);
                break;
              case "-":
                zoom(0.8);
                break;
              case "Home":
              case "0":
                fit();
                break;
              default:
                return;
            }
            event.preventDefault();
          }}
        >
          {proof?.urls && (
            <div
              className="ds-zoom-content ds-review-faces"
              style={scene}
              data-pending={!!entryVisible}
              data-switched={switched}
            >
              {sides.map((side) => (
                <figure
                  key={side}
                  data-face-proof={side}
                  data-hood-view={side === "back" ? (working?.mode ?? "natural") : undefined}
                  hidden={view !== "both" && view !== side}
                >
                  <Image
                    unoptimized
                    draggable={false}
                    src={side === "back" && working ? working.src : proof.urls![side]}
                    width={1774}
                    height={887}
                    onLoad={() => {
                      if (side === entry || entry === "both") setPainted(true);
                    }}
                    alt={name + " · " + w[side]}
                    loading="eager"
                  />
                  {outline && (
                    <Outline
                      mode={side === "back" ? working?.mode : undefined}
                      side={side}
                      vector={garment.registration === vectorRegistration}
                    />
                  )}
                </figure>
              ))}
            </div>
          )}
        </div>
        {entryVisible && box.width > 0 && (
          <div
            className="ds-review-arrival"
            style={{
              width: g.contentWidth,
              height: g.contentHeight,
              translate: box.dx + "px " + box.dy + "px",
            }}
          >
            <ProofBridge view={entry} onReady={settle} />
          </div>
        )}
        {!proof?.urls && (
          <div className="ds-review-loading" role="status">
            {proof ? (
              <button type="button" onClick={retry}>
                <StudioIcon name="reset" />
                {r.retry}
              </button>
            ) : (
              r.check
            )}
          </div>
        )}
      </div>
      <div className="ds-review-controls" role="group" aria-label={w.view}>
        {([...sides, "both"] as const).map((side) => {
          const label = side === "both" ? w.bothShort : w[side];
          return (
            <button
              type="button"
              key={side}
              aria-pressed={view === side}
              data-face={side}
              title={label}
              aria-label={label}
              onClick={() => change(side)}
            >
              {side === "both" ? (
                <StudioIcon name="both" />
              ) : (
                <>
                  <StudioIcon className="ds-face-icon" name={side} />
                  {proof?.urls && (
                    <Image
                      unoptimized
                      draggable={false}
                      width={58}
                      height={29}
                      alt=""
                      src={proof.urls[side]}
                    />
                  )}
                  <span>{label}</span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Outline({
  side,
  vector,
  mode = "natural",
}: {
  side: Side;
  vector: boolean;
  mode?: HoodView;
}) {
  const scale = hoodScale;
  return (
    <svg aria-hidden="true" className="ds-proof-outline" viewBox="0 0 1774 887">
      <g
        transform={
          mode === "unfold"
            ? `translate(${887 * (1 - scale)} ${hoodLift * scale}) scale(${scale})`
            : undefined
        }
      >
        <path
          d={
            mode !== "natural"
              ? mode === "unfold"
                ? unfoldedOutline
                : exposedOutline
              : vector
                ? garmentOutlinePath(side)
                : silhouetteOutline(side)
          }
          fill="none"
          stroke="currentColor"
          strokeWidth="var(--proof-stroke)"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </g>
    </svg>
  );
}
