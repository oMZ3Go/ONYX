import { useEffect, useRef, useState, type ReactNode } from "react";
import type { StudioCopy } from "../types";
import type { Editor } from "../editor/use-editor";
import type { DesignObject } from "../editor/document";
import { loadTextFont } from "../editor/text-fonts";
import { textSettings, type TextSettings } from "../editor/text-model";
import { StudioIcon } from "./studio-icon";
import { TextConfiguration } from "./text-configuration";
import { fontChange } from "./text-font-picker";

export function TextInspector({
  object,
  editor,
  copy,
  opacity,
}: {
  object: Extract<DesignObject, { kind: "text" }>;
  editor: Editor;
  copy: StudioCopy;
  opacity: ReactNode;
}) {
  const s = textSettings(object),
    labels = copy.textTools,
    controller = editor.controller;
  const [feedback, setFeedback] = useState("");
  const [pendingFont, setPendingFont] = useState<{
    id: string;
    style: TextSettings["style"];
  } | null>(null);
  const request = useRef(0);
  useEffect(
    () => () => {
      request.current++;
      controller.clearTextAppearance();
    },
    [controller],
  );
  const update = (patch: Partial<TextSettings>) => {
    try {
      controller.updateText(object.id, patch);
      setFeedback("");
    } catch {
      setFeedback(copy.textEditing.invalid);
    }
  };
  const font = async (id: string, style = s.style) => {
    const ticket = ++request.current;
    const revision = controller.getSnapshot().project.revision;
    const patch = fontChange(id, { ...s, style });
    setPendingFont({ id, style });
    setFeedback(copy.textEditing.loading);
    try {
      await loadTextFont(id, patch.style, s.text);
      if (ticket === request.current) {
        if (controller.getSnapshot().project.revision === revision) update(patch);
        else setFeedback("");
        setPendingFont(null);
      }
    } catch {
      if (ticket === request.current) setFeedback(copy.textEditing.fontError);
    }
  };
  return (
    <fieldset
      className="ds-text-inspector ds-element-group ds-type-section"
      disabled={object.locked || !object.visible}
    >
      <legend>
        <StudioIcon name="typeText" />
        {labels.typography}
      </legend>
      <button
        type="button"
        className="ds-text-edit"
        aria-label={copy.textEditing.edit}
        onClick={() => controller.beginTextEdit(object.id)}
      >
        <StudioIcon name="editText" />
        {copy.textEditing.edit}
      </button>
      <p className="ds-content-excerpt" dir="auto">
        {s.text}
      </p>
      <TextConfiguration
        editor={editor}
        settings={s}
        copy={copy}
        opacity={opacity}
        update={update}
        activeFont={pendingFont?.id}
        selectFont={(id) => void font(id)}
        changeStyle={(style) => void font(s.fontId, style)}
        previewInk={(fill) => controller.previewTextAppearance(object.id, { fill })}
        commitInk={(fill) => {
          controller.clearTextAppearance();
          if (fill.toLowerCase() !== s.fill.toLowerCase()) update({ fill });
        }}
        previewEffect={(effect, ink) =>
          controller.previewTextAppearance(object.id, {
            [effect === "stroke" ? "strokeInk" : "shadowInk"]: ink,
          })
        }
      />
      {feedback && (
        <p role="status" className="ds-subtle">
          {feedback}{" "}
          {feedback === copy.textEditing.fontError && pendingFont && (
            <button type="button" onClick={() => void font(pendingFont.id, pendingFont.style)}>
              {copy.textEditing.retry}
            </button>
          )}
        </p>
      )}
    </fieldset>
  );
}
