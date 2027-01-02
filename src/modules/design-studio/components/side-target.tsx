import { StudioIcon } from "./studio-icon";
import type { LocalizedStudioProps } from "../types";
import type { Editor } from "../editor/use-editor";

export function SideTarget({
  editor,
  copy,
  label,
  title = label,
}: { editor: Editor; label: string; title?: string } & LocalizedStudioProps) {
  return (
    <fieldset className="ds-editor-side">
      <legend>{title}</legend>
      {(["front", "back"] as const).map((side) => (
        <button
          type="button"
          key={side}
          aria-label={copy.workspace[side] + " · " + label}
          data-tooltip={copy.workspace[side] + " · " + label}
          aria-pressed={editor.state.activeSide === side}
          onClick={() => {
            if (editor.state.view === "both") editor.controller.setSide(side);
            else editor.controller.setView(side);
          }}
        >
          <StudioIcon name={side} />
          {copy.workspace[side]}
        </button>
      ))}
    </fieldset>
  );
}
