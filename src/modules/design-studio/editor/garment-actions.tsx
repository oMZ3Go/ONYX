import { useId, useState } from "react";
import { clickedBackdrop, useStudioDialog } from "../components/use-studio-dialog";
import { StudioOverlayHeading } from "../components/studio-overlay-heading";
import { StudioIcon } from "../components/studio-icon";
import type { LocalizedStudioProps } from "../types";
import type { Editor } from "./use-editor";
import { garmentPartCopy } from "../components/garment-part-copy";
import { hasPartOnSide, partsForSide, type GarmentPart } from "./garment-parts";
import "./garment-actions.css";

export const garmentLabels = {
  en: {
    title: "Hoodie placement",
    axis: "Mirror across the hoodie",
    x: "Left ↔ right",
    y: "Top ↔ bottom",
    preserve: "Keep artwork orientation",
    mirror: "Mirror selection",
    mirrorCopy: "Create mirrored copy",
    front: "Copy to front",
    back: "Copy to back",
    anatomy: "Place the copy on the same anatomical side and keep its artwork orientation.",
    recover: "Bring to hoodie center",
    move: "Move selected artwork",
    close: "Close placement options",
  },
  ar: {
    title: "موضع التصميم على الهودي",
    axis: "انعكاس حول مركز الهودي",
    x: "يمين ↔ يسار",
    y: "أعلى ↔ أسفل",
    preserve: "الاحتفاظ باتجاه الرسم",
    mirror: "عكس التحديد",
    mirrorCopy: "إنشاء نسخة منعكسة",
    front: "نسخ إلى الأمام",
    back: "نسخ إلى الخلف",
    anatomy: "تُوضَع النسخة في الجهة نفسها من جسم مرتدي الهودي مع الاحتفاظ باتجاه الرسم.",
    recover: "نقل إلى مركز الهودي",
    move: "تحريك الرسم المحدد",
    close: "إغلاق خيارات الموضع",
  },
};

export function GarmentActions({
  editor,
  copy,
  locale,
  onClose,
}: LocalizedStudioProps & { editor: Editor; onClose: () => void }) {
  const [open, setOpen] = useState(true);
  const [preserve, setPreserve] = useState(false);
  const [error, setError] = useState(false);
  const ref = useStudioDialog(open, onClose);
  const title = useId();
  const labels = garmentLabels[locale];
  const target = editor.state.activeSide === "back" ? "front" : "back";
  const { activeSide: side, project, selection } = editor.state;
  const selected = selection[side].map((id) => project.sides[side].objectsById[id]);
  const targeted = selected.length === 1 && Boolean(selected[0]?.garmentPart);
  const needsDestination = selected.some(
    (o) => o?.garmentPart && !hasPartOnSide(o.garmentPart, target),
  );
  const parts = garmentPartCopy[locale];
  const [fallback, setFallback] = useState<GarmentPart | "entire">();
  const recoveryLabel = targeted ? parts.recover : labels.recover;
  const dismiss = () => setOpen(false);
  function run(
    command: "mirror" | "mirrorCopy" | "oppositeCopy" | "recover",
    axis: "x" | "y" = "x",
  ) {
    try {
      if (command === "recover") editor.controller.recoverSelection();
      else if (!editor.controller.placeSelection(command, axis, preserve, fallback)) {
        setError(true);
        return;
      }
      dismiss();
    } catch {
      setError(true);
    }
  }
  return (
    <dialog
      ref={ref}
      className="ds-overlay ds-garment-actions"
      aria-labelledby={title}
      data-open={open}
      inert={!open}
      dir={locale === "ar" ? "rtl" : "ltr"}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        if (clickedBackdrop(event)) dismiss();
      }}
    >
      <StudioOverlayHeading
        id={title}
        title={labels.title}
        icon="garmentOutline"
        closeLabel={labels.close}
        onClose={dismiss}
      />
      <div className="ds-garment-actions-body">
        <section className="ds-placement-group" aria-labelledby={title + "-mirror"}>
          <h3 id={title + "-mirror"}>{labels.axis}</h3>
          <label className="ds-place-orientation">
            <input
              type="checkbox"
              checked={preserve}
              onChange={(event) => setPreserve(event.target.checked)}
            />
            {labels.preserve}
          </label>
          {(["mirror", "mirrorCopy"] as const).map((command) => (
            <fieldset key={command}>
              <legend>
                <StudioIcon name={command === "mirror" ? "move" : "duplicate"} />
                {labels[command]}
              </legend>
              <div className="ds-placement-directions">
                {(["x", "y"] as const).map((axis) => {
                  const name = labels[command] + " · " + labels[axis];
                  return (
                    <button
                      key={axis}
                      type="button"
                      className="ds-element-action"
                      aria-label={name}
                      title={name}
                      onClick={() => run(command, axis)}
                    >
                      <StudioIcon name={axis === "x" ? "hoodieMirrorX" : "hoodieMirrorY"} />
                      {labels[axis]}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </section>
        <div className="ds-placement-transfer">
          {needsDestination && (
            <label className="ds-part-field">
              {parts.destination}
              <select
                value={fallback ?? ""}
                onChange={(event) => {
                  const value = event.target.value;
                  setFallback(
                    value === "entire" || hasPartOnSide(value, target) ? value : undefined,
                  );
                }}
              >
                <option value="">{parts.choose}</option>
                <option value="entire">{parts.entire}</option>
                {partsForSide(target).map((part) => (
                  <option key={part} value={part}>
                    {parts.parts[part]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            className="ds-element-action"
            aria-describedby={title + "-corresponding"}
            title={labels.anatomy}
            disabled={needsDestination && !fallback}
            onClick={() => run("oppositeCopy")}
          >
            <StudioIcon name={target === "front" ? "copyToFront" : "copyToBack"} />
            {labels[target]}
          </button>
          <p className="ds-subtle" id={title + "-corresponding"}>
            {labels.anatomy}
          </p>
        </div>
        <button
          type="button"
          className="ds-element-action ds-placement-center"
          onClick={() => run("recover")}
          title={recoveryLabel}
        >
          <StudioIcon name="smartAlignment" />
          {recoveryLabel}
        </button>
        {error && <p role="alert">{copy.editor.invalid}</p>}
      </div>
    </dialog>
  );
}
