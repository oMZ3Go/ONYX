import { useState } from "react";
import { textLimits, type TextSettings } from "../editor/text-model";
import type { Editor } from "../editor/use-editor";
import type { StudioCopy } from "../types";
import { StudioIcon } from "./studio-icon";
import { TypeNumber } from "./text-format-controls";
import "./text-stretch.css";

export function TextStretch({
  settings: s,
  labels,
  editor,
  update,
}: {
  settings: TextSettings;
  labels: StudioCopy["textTools"];
  editor: Editor;
  update: (patch: Partial<TextSettings>) => void;
}) {
  const [linked, setLinked] = useState(false);
  const [reset, setReset] = useState(0);
  const mode = editor.state.textResize;
  const { min, max } = textLimits.scale;
  const field = (axis: "scaleX" | "scaleY") => {
    const other = axis === "scaleX" ? "scaleY" : "scaleX";
    const ratio = s[axis] / s[other];
    // Restrict linked edits to values that keep both axes in bounds.
    const range = linked
      ? { min: Math.max(min, min * ratio), max: Math.min(max, max * ratio) }
      : textLimits.scale;
    return (
      <TypeNumber
        key={axis + reset}
        label={labels[axis]}
        value={s[axis]}
        range={range}
        error={labels.invalidNumber}
        commit={(n) =>
          update({
            [axis]: n,
            ...(linked && { [other]: Math.max(min, Math.min(max, n / ratio)) }),
          })
        }
      />
    );
  };
  return (
    <div className="ds-text-stretch" role="group" aria-label={labels.resizeMode}>
      <div className="ds-text-segments">
        <span className="ds-type-label">{labels.resizeMode}</span>
        {(["frame", "stretch"] as const).map((key) => (
          <button
            type="button"
            key={key}
            aria-pressed={mode === key}
            onClick={() => editor.controller.setTextResize(key)}
          >
            <StudioIcon name={key === "frame" ? "expand" : "aspectRatio"} />
            {labels[key]}
          </button>
        ))}
      </div>
      {mode === "stretch" && (
        <div className="ds-text-segments ds-scale-fields">
          {field("scaleX")}
          <button
            type="button"
            aria-pressed={linked}
            aria-label={labels.linkScales}
            title={labels.linkScales}
            onClick={() => setLinked(!linked)}
          >
            <StudioIcon name={linked ? "linked" : "unlinked"} />
          </button>
          {field("scaleY")}
          <button
            type="button"
            aria-label={labels.resetScales}
            title={labels.resetScales}
            onClick={() => {
              // Clear both uncommitted inputs even if the stored scales are already 100%.
              setReset((version) => version + 1);
              update({ scaleX: 100, scaleY: 100 });
            }}
          >
            <StudioIcon name="reset" />
          </button>
        </div>
      )}
    </div>
  );
}
