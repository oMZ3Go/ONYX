import { wrapToolsAvailable } from "./availability";
import { useId, useState, useRef } from "react";
import { clickedBackdrop, useStudioDialog } from "../components/use-studio-dialog";
import { StudioOverlayHeading } from "../components/studio-overlay-heading";
import { StudioIcon } from "../components/studio-icon";
import type { LocalizedStudioProps } from "../types";
import type { Editor } from "./use-editor";
import { PartField, PartPickerContent } from "../components/garment-part-control";
import { garmentMaterialSrc } from "./garment-material";
import { garmentPartPath } from "./vector-hoodie";
import { embeddedURL } from "../projects/active-resources";
import { garmentPartCopy } from "../components/garment-part-copy";
import { vectorRegistration, hasPartOnSide, partsForSide, type GarmentPart } from "./garment-parts";
import "./garment-actions.css";

export const garmentLabels = {
  en: {
    title: "Design Placement",
    area: "Area",
    position: "Position & Copies",
    pending: "Apply the print area before moving or copying.",
    mixed: "Each layer keeps its own print area.",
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
    title: "موضع التصميم",
    area: "المنطقة",
    position: "الموضع والنسخ",
    pending: "طبّق منطقة الطباعة قبل النقل أو النسخ.",
    mixed: "تحتفظ كل طبقة بمنطقة الطباعة الخاصة بها.",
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
  startPosition = false,
}: LocalizedStudioProps & { editor: Editor; onClose: () => void; startPosition?: boolean }) {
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
  const single = selected.length === 1 ? selected[0] : undefined;
  const [part, setPart] = useState(single?.garmentPart);
  const [wrap, setWrap] = useState(!!single?.seamWrap);
  const [position, setPosition] = useState(startPosition || !single);
  const [picking, setPicking] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const vector = project.garment.registration === vectorRegistration;
  const src = garmentMaterialSrc(side, project.garment);
  const dirty = !!single && (part !== single.garmentPart || wrap !== !!single.seamWrap);
  const changePart = (next?: GarmentPart) => {
    setPart(next);
    if (next && !hasPartOnSide(next, target)) setWrap(false);
  };
  const done = () => {
    try {
      if (dirty && !editor.controller.setGarmentPart(part, wrap)) {
        setError(true);
        return;
      }
      setOpen(false);
    } catch {
      setError(true);
    }
  };
  const recoveryLabel = targeted ? parts.recover : labels.recover;
  const dismiss = () => {
    if (picking) {
      setPicking(false);
      requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }));
    } else setOpen(false);
  };
  const running = useRef(false);
  function run(
    command: "mirror" | "mirrorCopy" | "oppositeCopy" | "recover",
    axis: "x" | "y" = "x",
  ) {
    if (dirty || running.current) return;
    running.current = true;
    try {
      if (command === "recover") editor.controller.recoverSelection();
      else if (!editor.controller.placeSelection(command, axis, preserve, fallback)) {
        running.current = false;
        setError(true);
        return;
      }
      dismiss();
    } catch {
      running.current = false;
      setError(true);
    }
  }
  return (
    <dialog
      ref={ref}
      className="ds-overlay ds-garment-actions"
      aria-labelledby={picking ? title + "-pick" : title}
      data-picking={picking}
      data-position={position}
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
        <div role="group" className="ds-place-tabs" aria-label={labels.title}>
          <button type="button" aria-pressed={!position} onClick={() => setPosition(false)}>
            {labels.area}
          </button>
          <button type="button" aria-pressed={position} onClick={() => setPosition(true)}>
            {labels.position}
          </button>
        </div>
        <section className="ds-place-area">
          <h3>{parts.show}</h3>
          <div className="ds-place-current">
            <StudioIcon name="garmentOutline" />
            {copy.workspace[side]}
          </div>
          {vector && (
            <svg className="ds-region-preview" viewBox="0 0 1774 887" aria-hidden="true">
              <image width="1774" height="887" href={embeddedURL(src) ?? src} />
              {part && (
                <path
                  d={garmentPartPath(side, part)}
                  fill="var(--ds-canvas-selection)"
                  opacity=".37"
                />
              )}
            </svg>
          )}
          {single ? (
            <>
              {vector && (
                <PartField
                  editor={editor}
                  locale={locale}
                  copy={copy}
                  side={side}
                  value={part}
                  onChange={changePart}
                  onPick={(button) => {
                    opener.current = button;
                    setPicking(true);
                    requestAnimationFrame(() =>
                      ref.current
                        ?.querySelector<HTMLButtonElement>(".ds-pick-content button")
                        ?.focus(),
                    );
                  }}
                />
              )}
              {wrapToolsAvailable && (
                <label className="ds-place-orientation">
                  <input
                    type="checkbox"
                    checked={wrap}
                    disabled={!!part && !hasPartOnSide(part, target)}
                    onChange={(e) => setWrap(e.target.checked)}
                  />
                  {copy.seams.title}
                </label>
              )}
              {wrapToolsAvailable && part && !hasPartOnSide(part, target) && (
                <p className="ds-subtle">{parts.localOnly}</p>
              )}
            </>
          ) : (
            <p>{labels.mixed}</p>
          )}
        </section>
        <div className="ds-place-position">
          <h3>{labels.position}</h3>
          {dirty && <p role="status">{labels.pending}</p>}
          <fieldset className="ds-place-commands" disabled={dirty}>
            <section className="ds-placement-group" aria-labelledby={title + "-mirror"}>
              <span className="ds-subtle" id={title + "-mirror"}>
                {labels.axis}
              </span>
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
                          data-tooltip={name}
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
                data-tooltip={labels.anatomy}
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
              data-tooltip={recoveryLabel}
            >
              <StudioIcon name="smartAlignment" />
              {recoveryLabel}
            </button>
          </fieldset>
        </div>
        {error && <p role="alert">{copy.editor.invalid}</p>}
      </div>
      <footer className="ds-overlay-footer">
        <button type="button" onClick={dismiss} className="ds-placement-cancel">
          <StudioIcon name="closePreview" />
          {parts.cancel}
        </button>
        <button type="button" onClick={done} className="ds-overlay-primary ds-placement-apply">
          <StudioIcon name="check" />
          {dirty ? parts.apply : copy.arrangement.done}
        </button>
      </footer>
      {picking && (
        <PartPickerContent
          editor={editor}
          copy={copy}
          locale={locale}
          side={side}
          title={title + "-pick"}
          value={part}
          onChange={changePart}
          onClose={dismiss}
        />
      )}
    </dialog>
  );
}
