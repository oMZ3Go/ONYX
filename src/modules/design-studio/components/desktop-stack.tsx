import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { stackHeights, type DesktopLayout, type DesktopPanel } from "../desktop-layout";
import { ResizeSeparator } from "./panel-resize-handle";

export function DesktopStack({
  ids,
  layout,
  sections,
  label,
  onWeights,
}: {
  ids: DesktopPanel[];
  layout: DesktopLayout;
  sections: Record<DesktopPanel, ReactNode>;
  label: (above: DesktopPanel, below: DesktopPanel) => string;
  onWeights: (weights: Partial<DesktopLayout["weights"]>) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  const [live, setLive] = useState<number[] | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.height > 0) setHeight(entry.contentRect.height);
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const sizes = stackHeights(ids, layout.weights, height ?? 600);
  const pixels = live?.length === ids.length ? live : sizes.pixels;
  const tracks = ids.map((id, i) =>
    height == null ? `minmax(0, ${layout.weights[id]}fr)` : `${pixels[i]}px`,
  );
  function resized(index: number, value: number) {
    const sizesAfter = [...sizes.pixels];
    sizesAfter[index + 1] = sizesAfter[index]! + sizesAfter[index + 1]! - value;
    sizesAfter[index] = value;
    return sizesAfter;
  }
  return (
    <div
      ref={ref}
      className={`ds-desktop-stack${ids.some((id) => id !== "library") ? " ds-inspector" : ""}`}
      style={{ gridTemplateRows: tracks.join(" 12px ") }}
    >
      {ids.map((id, index) => {
        const total = (sizes.pixels[index] ?? 0) + (sizes.pixels[index + 1] ?? 0);
        const percent = (px: number) => Math.round((px / (total || 1)) * 100);
        return (
          <Fragment key={id}>
            <div className="ds-desktop-pane" data-pane={id}>
              {sections[id]}
            </div>
            {index + 1 < ids.length && (
              <ResizeSeparator
                className="ds-inspector-divider"
                orientation="horizontal"
                label={label(id, ids[index + 1]!)}
                value={pixels[index]!}
                minimum={sizes.minimum}
                maximum={total - sizes.minimum}
                ariaValues={{
                  "aria-valuemin": percent(sizes.minimum),
                  "aria-valuemax": percent(total - sizes.minimum),
                  "aria-valuenow": percent(pixels[index]!),
                }}
                preview={(value) => setLive(value === null ? null : resized(index, value))}
                commit={(value) => {
                  const sum = ids.reduce((n, p) => n + layout.weights[p], 0);
                  const next = resized(index, value);
                  onWeights(
                    Object.fromEntries(
                      ids.map((p, i) => [p, (sum * next[i]!) / (sizes.available || 1)]),
                    ),
                  );
                }}
              />
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
