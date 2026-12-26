import { alignments, type StrokeAlignment } from "../editor/stroke";
import type { StudioCopy } from "../types";
export function StrokePosition({
  copy,
  value,
  change,
}: {
  copy: StudioCopy;
  value: StrokeAlignment;
  change: (next: StrokeAlignment) => void;
}) {
  const labels = copy.strokeAlignment;
  return (
    <div className="ds-vector-modes ds-stroke-position" role="group" aria-label={labels.label}>
      {alignments.map((a) => (
        <button type="button" key={a} aria-pressed={a === value} onClick={() => change(a)}>
          {labels[a]}
        </button>
      ))}
    </div>
  );
}
