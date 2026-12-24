import { useEffect, useEffectEvent, useRef, useState, type AriaAttributes } from "react";

interface Props {
  className: string;
  label: string;
  orientation: "horizontal" | "vertical";
  controls?: string;
  value: number;
  minimum: number;
  maximum: number;
  sign?: number;
  ariaValues?: Pick<AriaAttributes, "aria-valuemin" | "aria-valuemax" | "aria-valuenow">;
  preview?: (value: number | null) => void;
  commit: (value: number) => void;
  onDragging?: (dragging: boolean) => void;
}
export function ResizeSeparator({
  className,
  label,
  orientation,
  controls,
  value,
  minimum,
  maximum,
  sign = 1,
  ariaValues,
  preview,
  commit,
  onDragging,
}: Props) {
  const drag = useRef<{
    pointer: number;
    coordinate: number;
    start: number;
    latest: number;
    frame: number | null;
  } | null>(null);
  const vertical = orientation === "vertical";
  // Width changes affect garment fit and every transformed layer. Track the proposed
  // edge locally, then resize the real grid exactly once on release.
  const [edge, setEdge] = useState<number | null>(null);
  const clamp = (pixels: number) => Math.max(minimum, Math.min(maximum, pixels));
  function finish(save: boolean) {
    const state = drag.current;
    if (!state) return;
    drag.current = null;
    if (state.frame !== null) cancelAnimationFrame(state.frame);
    if (save && state.latest !== state.start) commit(state.latest);
    setEdge(null);
    preview?.(null);
    onDragging?.(false);
  }
  const cancel = useEffectEvent(() => finish(false));
  useEffect(() => {
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("blur", cancel);
      cancel();
    };
  }, []);
  return (
    <div
      className={className}
      data-moving={edge !== null}
      style={edge === null ? undefined : { transform: `translateX(${(edge - value) * sign}px)` }}
      role="separator"
      tabIndex={0}
      aria-orientation={orientation}
      aria-label={label}
      aria-controls={controls}
      aria-valuemin={Math.round(minimum)}
      aria-valuemax={Math.round(maximum)}
      aria-valuenow={edge ?? Math.round(value)}
      {...ariaValues}
      onPointerDown={(event) => {
        if (event.button !== 0 || drag.current) return;
        event.preventDefault();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        if (vertical) setEdge(value);
        drag.current = {
          pointer: event.pointerId,
          coordinate: vertical ? event.clientX : event.clientY,
          start: value,
          latest: value,
          frame: null,
        };
        onDragging?.(true);
      }}
      onPointerMove={(event) => {
        const state = drag.current;
        if (!state || state.pointer !== event.pointerId) return;
        state.latest = clamp(
          state.start + ((vertical ? event.clientX : event.clientY) - state.coordinate) * sign,
        );
        if (state.frame === null)
          state.frame = requestAnimationFrame(() => {
            state.frame = null;
            if (vertical) setEdge(Math.round(state.latest));
            else preview?.(state.latest);
          });
      }}
      onPointerUp={(event) => {
        const state = drag.current;
        if (!state || state.pointer !== event.pointerId) return;
        state.latest = clamp(
          state.start + ((vertical ? event.clientX : event.clientY) - state.coordinate) * sign,
        );
        finish(true);
      }}
      onLostPointerCapture={() => finish(false)}
      onPointerCancel={() => finish(false)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape" && drag.current) {
          event.preventDefault();
          finish(false);
          return;
        }
        if (drag.current) return;
        const step = (event.shiftKey ? 40 : 16) * sign;
        const next = {
          Home: minimum,
          End: maximum,
          [vertical ? "ArrowLeft" : "ArrowUp"]: value - step,
          [vertical ? "ArrowRight" : "ArrowDown"]: value + step,
        }[event.key];
        if (next !== undefined) {
          event.preventDefault();
          commit(clamp(next));
        }
      }}
    />
  );
}
