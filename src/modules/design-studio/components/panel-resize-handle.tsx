import { useEffect, useEffectEvent, useRef, type AriaAttributes } from "react";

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
  preview: (value: number | null) => void;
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
  const clamp = (pixels: number) => Math.max(minimum, Math.min(maximum, pixels));
  function finish(save: boolean) {
    const state = drag.current;
    if (!state) return;
    drag.current = null;
    if (state.frame !== null) cancelAnimationFrame(state.frame);
    if (save && state.latest !== state.start) commit(state.latest);
    preview(null);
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
      role="separator"
      tabIndex={0}
      aria-orientation={orientation}
      aria-label={label}
      aria-controls={controls}
      aria-valuemin={Math.round(minimum)}
      aria-valuemax={Math.round(maximum)}
      aria-valuenow={Math.round(value)}
      {...ariaValues}
      onPointerDown={(event) => {
        if (event.button !== 0 || drag.current) return;
        event.preventDefault();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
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
            preview(state.latest);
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
export function PanelResizeHandle({
  side,
  label,
  width,
  maximum,
  onResize,
  onPreview,
  onDragging,
}: {
  side: "library" | "inspector";
  label: string;
  width: number;
  maximum: number;
  onResize: (width: number) => void;
  onPreview: (width: number | null) => void;
  onDragging: (dragging: boolean) => void;
}) {
  return (
    <ResizeSeparator
      className="ds-panel-resizer"
      orientation="vertical"
      label={label}
      controls={`ds-${side}-panel`}
      value={width}
      minimum={260}
      maximum={maximum}
      sign={side === "library" ? 1 : -1}
      commit={(value) => onResize(Math.round(value))}
      preview={onPreview}
      onDragging={onDragging}
    />
  );
}
