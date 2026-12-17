import Image from "next/image";
import { ProofBridge } from "./proof-bridge";
import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import type { LocalizedStudioProps, ViewMode } from "../types";
import { StudioIcon } from "../components/studio-icon";
import { reviewCopy } from "./copy";
import type { Proof } from "./use-review-proof";

type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const sides = ["front", "back"] as const;
type Props = LocalizedStudioProps & {
  view: ViewMode;
  setView: (view: ViewMode) => void;
  proof?: Proof;
  retry: () => void;
  name: string;
};
export function ReviewStage({ view, setView, proof, retry, name, locale, copy }: Props) {
  const w = copy.workspace,
    r = reviewCopy[locale];
  const [entry] = useState(view);
  const [painted, setPainted] = useState(false);
  const [zoom, setZoom] = useState(1);
  const preview = useRef<HTMLDivElement>(null);
  const points = useRef(new Map<number, Point>());
  const start = useRef<{
    point: Point;
    left: number;
    top: number;
    distance: number;
    scale: number;
  } | null>(null);
  const change = (side: ViewMode) => {
    start.current = null;
    points.current.clear();
    setView(side);
    setZoom(1);
  };
  const turn = (next: boolean) =>
    change(view === "both" ? (next ? "front" : "back") : view === "back" ? "front" : "back");
  const mark = sides.reduce(
    (bits, side, i) =>
      bits | (proof?.ink?.[side].layers || proof?.ink?.[side].incoming ? 1 << i : 0),
    0,
  );
  useLayoutEffect(() => {
    const el = preview.current;
    if (!el) return;
    const origin = start.current;
    const scale = zoom / (origin?.scale ?? 1);
    el.scrollLeft = origin?.distance
      ? (origin.left + origin.point.x) * scale - origin.point.x
      : (el.scrollWidth - el.clientWidth) / 2;
    el.scrollTop = origin?.distance
      ? (origin.top + origin.point.y) * scale - origin.point.y
      : (el.scrollHeight - el.clientHeight) / 2;
  }, [zoom, view, proof]);
  const pointer = (e: PointerEvent<HTMLDivElement>) => ({ x: e.clientX, y: e.clientY });
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || points.current.size >= 2) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    points.current.set(e.pointerId, pointer(e));
    const [a, b] = points.current.values();
    const rect = el.getBoundingClientRect();
    start.current = {
      point: b ? { x: (a!.x + b.x) / 2 - rect.x, y: (a!.y + b.y) / 2 - rect.y } : a!,
      left: el.scrollLeft,
      top: el.scrollTop,
      distance: b ? Math.max(1, distance(a!, b)) : 0,
      scale: zoom,
    };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const g = start.current;
    if (!g || !points.current.has(e.pointerId)) return;
    points.current.set(e.pointerId, pointer(e));
    const [a, b] = points.current.values();
    if (b && g.distance)
      setZoom(Math.min(4, Math.max(1, (g.scale * distance(a!, b)) / g.distance)));
    else if (zoom > 1) {
      e.currentTarget.scrollLeft = g.left + g.point.x - e.clientX;
      e.currentTarget.scrollTop = g.top + g.point.y - e.clientY;
    }
  };
  const end = (e: PointerEvent<HTMLDivElement>) => {
    if (!points.current.delete(e.pointerId)) return;
    const g = start.current;
    start.current = null;
    if (e.type !== "pointerup" || !g || g.distance || zoom !== 1) return;
    const dx = e.clientX - g.point.x;
    if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(e.clientY - g.point.y) * 1.6)
      turn(dx < 0 === (locale === "en"));
  };
  return (
    <section className="ds-review-stage" aria-label={w.preview} data-view={view}>
      <div className="ds-proof-tools">
        <span className="ds-proof-mark" aria-live="polite">
          <StudioIcon name="layers" />
          {proof?.ink ? r.print[mark] : w.preview}
        </span>
        <div role="group" dir="ltr" aria-label={w.zoom}>
          {zoom > 1 && (
            <>
              <button
                type="button"
                aria-label={w.zoomOut}
                onClick={() => setZoom(Math.max(1, zoom - 0.5))}
              >
                <StudioIcon name="minus" />
              </button>
              <button type="button" title={w.fit} aria-label={w.fit} onClick={() => setZoom(1)}>
                <StudioIcon name="fit" />
              </button>
            </>
          )}
          <button
            type="button"
            aria-label={w.zoomIn}
            disabled={zoom >= 4 || !proof?.urls}
            onClick={() => setZoom(Math.min(4, zoom + 0.5))}
          >
            <StudioIcon name={zoom > 1 ? "plus" : "inspect"} />
          </button>
        </div>
      </div>
      <div
        className="ds-review-preview"
        dir="ltr"
        ref={preview}
        aria-busy={!proof}
        tabIndex={zoom > 1 ? 0 : undefined}
        aria-label={w.preview}
        data-zoomed={zoom > 1}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
        {!painted && view === entry && (!proof || proof.urls) && <ProofBridge view={entry} />}
        {proof?.urls ? (
          <div
            className="ds-review-faces"
            data-both={view === "both"}
            style={{ "--review-zoom": zoom } as CSSProperties}
          >
            {sides.map((side) => (
              <figure key={side} aria-hidden={view !== side && view !== "both"}>
                <Image
                  unoptimized
                  draggable={false}
                  src={proof.urls![side]}
                  onLoad={() => {
                    if (side === entry || entry === "both") setPainted(true);
                  }}
                  width={1774}
                  height={887}
                  alt={name + " · " + w[side]}
                  loading="eager"
                />
                {view === "both" && <figcaption>{w[side]}</figcaption>}
              </figure>
            ))}
          </div>
        ) : (
          <div className="ds-review-loading" role="status" dir="auto">
            <StudioIcon name="garmentOutline" />
            {proof ? (
              <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={retry}>
                <StudioIcon name="reset" />
                {r.retry}
              </button>
            ) : (
              r.check
            )}
          </div>
        )}
      </div>
      {zoom === 1 &&
        (["previous", "next"] as const).map((key) => (
          <button
            type="button"
            className={"ds-face-arrow " + key}
            key={key}
            aria-label={r[key]}
            onClick={() => turn(key === "next")}
          >
            <StudioIcon name="chevron" />
          </button>
        ))}
      <div className="ds-review-controls" role="group" aria-label={w.view}>
        {([...sides, "both"] as const).map((side) => (
          <button
            type="button"
            key={side}
            aria-pressed={view === side}
            data-face={side}
            title={side === "both" ? w.bothShort : w[side]}
            aria-label={side === "both" ? w.bothShort : w[side]}
            onClick={() => change(side)}
          >
            {side === "both" ? (
              <StudioIcon name="layers" />
            ) : (
              <>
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
                {w[side]}
              </>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}
