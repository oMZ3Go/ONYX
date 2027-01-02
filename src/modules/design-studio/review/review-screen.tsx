import { useEffect, useMemo, useRef, useState } from "react";
import { focusDialogButton } from "../components/use-studio-dialog";
import { hoodieSwatch } from "../components/garment-presentation";
import { StudioIcon } from "../components/studio-icon";
import { garmentPartCopy } from "../components/garment-part-copy";
import type { SizeLine } from "../editor/document";
import type { Editor } from "../editor/use-editor";
import type { ProjectWorkspace } from "../projects/use-project-workspace";
import type { GarmentProduct, LocalizedStudioProps, Side, ViewMode } from "../types";
import { reviewSizes, selectedLines, chooseSize, centimeter, isQuantity } from "./sizes";
import { pieceCount, reviewCopy } from "./copy";
import { AddSizeDialog } from "./add-size-dialog";
import { SizeGuide } from "./size-guide";
import { useReviewProof } from "./use-review-proof";
import { ReviewStage } from "./review-stage";
import { calculateQuote, catalogReview, lineLimit, reviewSnapshot } from "./pricing";
import { Costs, ReviewDetails, type DetailView } from "./review-details";
import "./review.css";
import "./options.css";
import "./details.css";

const faces = ["front", "back"] as const;
interface ReviewProps extends LocalizedStudioProps {
  practiceOrder?: () => void;
  editor: Editor;
  product: GarmentProduct;
  projects: ProjectWorkspace;
  onEdit: (side?: Side, id?: string) => void;
}

export function ReviewScreen({
  editor,
  product,
  projects,
  copy,
  locale,
  onEdit,
  practiceOrder,
}: ReviewProps) {
  const {
    controller,
    state: { project },
  } = editor;
  const r = reviewCopy[locale];
  const { proof, retry } = useReviewProof(editor);
  const [view, setView] = useState<ViewMode>(editor.state.view);
  const [inspectOnly, setInspectOnly] = useState(false);
  const [dialog, setDialog] = useState<"guide" | "add" | DetailView>();
  const [missing, setMissing] = useState(false);
  const [raw, setRaw] = useState<string | null>(null);
  const options = useRef<HTMLDivElement>(null);
  const save = useRef<HTMLButtonElement>(null);
  const counter = useRef<HTMLInputElement>(null);
  const { catalog } = editor;
  const { config, lines, printed, quote } = useMemo(() => {
    const config = catalogReview.read(catalog, project);
    const lines = selectedLines(project);
    const printed = faces.filter(
      (side) => proof?.ink?.[side].layers || proof?.ink?.[side].incoming,
    );
    const quote =
      !practiceOrder && config && proof?.ink
        ? calculateQuote(reviewSnapshot(project, config, lines, printed, proof.ink), config)
        : null;
    return { config, lines, printed, quote };
  }, [project, catalog, proof, practiceOrder]);
  const sizes = reviewSizes(project, locale, editor.catalog).map((s) => ({
    ...s,
    available: lineLimit(config, s.id) > 0,
  }));
  const validLines = lines.filter((line) => lineLimit(config, line.sizeId) > 0);
  const active = validLines[0];
  const selected = sizes.find((s) => s.id === active?.sizeId);
  const quantity = active?.quantity ?? 1;
  const limit = selected ? lineLimit(config, selected.id) : 0;
  const invalid =
    !!selected &&
    ((raw !== null && (!/^\d+$/.test(raw) || !isQuantity(Number(raw)))) ||
      Number(raw ?? quantity) > limit);
  const removed = lines.length !== validLines.length;
  const color = project.garment.color ?? "black";
  const colorName = garmentPartCopy[locale].colors[color];
  const fit = config?.variant.fit?.name[locale];
  const name = product.name[locale];
  const preview = config?.variant.availability === "preview";
  const print = proof?.ink
    ? r.print[(printed.includes("front") ? 1 : 0) + (printed.includes("back") ? 2 : 0)]!
    : copy.workspace.preview;
  const locked = !!projects.busy || !!projects.prompt;
  const count = (id: string) => validLines.find((line) => line.sizeId === id)?.quantity;
  const remaining = sizes.filter((s) => s.available && !count(s.id));
  const canAdd = !!selected && remaining.length > 0;
  // Keep the visual order stable when switching the active line in the document.
  const entries = sizes.flatMap(({ id, label }) => {
    const quantity = count(id);
    return quantity ? [{ id, label, quantity }] : [];
  });
  const multiple = entries.length > 1;
  const swatch = hoodieSwatch(color, project.garment);
  const measurements = selected?.measurements;
  const measure =
    measurements &&
    (["chest", "length"] as const)
      .flatMap((key) => {
        const value = measurements[key];
        return value && value > 0
          ? [r[key] + " " + centimeter(value, measurements.unit, locale)]
          : [];
      })
      .join(" · ");
  const overLimit = validLines.find((line) => line.quantity > lineLimit(config, line.sizeId));
  const error = invalid
    ? r.invalid + " " + limit.toLocaleString(locale)
    : removed
      ? r.removed
      : overLimit
        ? overLimit.sizeId +
          " · " +
          r.invalid +
          " " +
          lineLimit(config, overLimit.sizeId).toLocaleString(locale)
        : missing
          ? r.choose
          : "";
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "s" &&
        !e.isComposing &&
        !document.querySelector("dialog:modal")
      ) {
        e.preventDefault();
        save.current?.click();
      }
    };
    window.addEventListener("keydown", shortcut, true);
    return () => window.removeEventListener("keydown", shortcut, true);
  }, []);
  function update(next: SizeLine[]) {
    const [first, ...rest] = next;
    controller.setReview(first?.sizeId ?? null, first?.quantity ?? 1, rest);
    setMissing(false);
    setRaw(null);
  }
  function select(sizeId: string, mode: "replace" | "add" = "replace") {
    if (locked || !sizes.some((s) => s.id === sizeId && s.available)) return;
    const next = chooseSize(validLines, sizeId, mode);
    if (next !== validLines || removed) update(next);
  }
  function setQuantity(next: number) {
    if (!active || !isQuantity(next) || next > limit) return;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      counter.current?.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: 160 });
    update([{ ...active, quantity: next }, ...validLines.slice(1)]);
  }
  function proceed(action: "save" | "order") {
    if (!selected || removed || quote?.warnings.includes("selection")) {
      setMissing(true);
      options.current
        ?.querySelector<HTMLInputElement>("input:enabled")
        ?.focus({ preventScroll: true });
      return;
    }
    if (action === "save") projects.save(false, view);
    else if (practiceOrder) practiceOrder();
    else setDialog("order");
  }
  const blocked = locked || !proof?.urls || invalid || !!overLimit;
  const costs = { quote: invalid || removed ? null : quote, locale, printed: printed.length > 0 };
  const closeDialog = () => setDialog(undefined);
  const note = error || measure || (preview ? r.stock : "");
  return (
    <main
      className="ds-review"
      id="main-content"
      aria-labelledby="ds-review-heading"
      data-inspect-only={inspectOnly}
    >
      <button
        className="ds-review-pager"
        type="button"
        onClick={() => setInspectOnly(!inspectOnly)}
      >
        <StudioIcon name={inspectOnly ? "ruler" : "garmentOutline"} />
        {inspectOnly ? r.size : r.face}
      </button>
      <ReviewStage
        editor={editor}
        view={view}
        setView={setView}
        proof={proof}
        retry={retry}
        name={name + " · " + colorName}
        garment={project.garment}
        print={print}
        inspect={() => setDialog("design")}
        copy={copy}
        locale={locale}
      />
      <section className="ds-review-options" aria-label={name}>
        <div className="ds-review-form">
          <header className="ds-review-product">
            <div>
              <h2 aria-label={name}>
                <span>{name}</span>
                <span>{r.garment}</span>
              </h2>
            </div>
            <button
              type="button"
              className="ds-edit-design"
              disabled={locked}
              aria-label={r.edit}
              data-tooltip={r.edit}
              onClick={() => onEdit()}
            >
              <StudioIcon name="pencil" />
              <span>{r.edit}</span>
              <span>{r.editShort}</span>
            </button>
            <button
              type="button"
              className="ds-review-save"
              ref={save}
              onClickCapture={focusDialogButton}
              aria-label={r.save}
              data-tooltip={r.save}
              disabled={blocked}
              onClick={() => proceed("save")}
            >
              <StudioIcon name="bookmark" />
              <span>{r.save}</span>
            </button>
          </header>
          <div className="ds-size-field">
            <div className="ds-size-top">
              <h3 id="ds-size-title">{r.size}</h3>
              <button
                type="button"
                className="ds-size-guide"
                aria-label={r.guide}
                data-tooltip={r.guide}
                aria-haspopup="dialog"
                disabled={locked}
                onClick={() => setDialog("guide")}
              >
                <StudioIcon name="ruler" />
                <span>{r.guide}</span>
              </button>
            </div>
            <div
              dir="ltr"
              className="ds-size-list"
              ref={options}
              role="group"
              aria-labelledby="ds-size-title"
              aria-describedby="ds-size-note"
            >
              {sizes.map((size) => {
                const n = count(size.id);
                return (
                  <label key={size.id} data-tooltip={size.available ? size.label : r.unavailable}>
                    <input
                      type="radio"
                      name="review-size"
                      data-size={size.id}
                      data-count={n}
                      disabled={locked || !size.available}
                      checked={selected?.id === size.id}
                      value={size.id}
                      onChange={() => select(size.id)}
                      onClick={() => {
                        if (removed && selected?.id === size.id) select(size.id);
                      }}
                      aria-label={size.label + (n ? " × " + n.toLocaleString(locale) : "")}
                    />
                    <bdi>{size.label}</bdi>
                  </label>
                );
              })}
            </div>
            <p id="ds-size-note" role={error ? "alert" : "status"} data-error={!!error}>
              {note}
            </p>
          </div>
          {multiple && (
            <div className="ds-size-lines" role="group" aria-label={r.line} dir="ltr">
              {entries.map(({ id, label, quantity }) => (
                <button
                  type="button"
                  key={id}
                  disabled={locked}
                  data-line={id}
                  aria-pressed={id === selected?.id}
                  onClick={() => select(id)}
                >
                  <bdi>{label}</bdi>
                  <span>× {quantity.toLocaleString(locale, { useGrouping: false })}</span>
                </button>
              ))}
            </div>
          )}
          <div className="ds-quantity-row">
            <label htmlFor="ds-quantity">{r.quantity}</label>
            <div className="ds-stepper" dir="ltr" role="group" aria-label={r.quantity}>
              <button
                type="button"
                data-quantity="minus"
                disabled={locked || !selected || quantity <= 1}
                aria-label={r.minus}
                onClick={() => setQuantity(Math.min(limit, quantity - 1))}
              >
                <StudioIcon name="minus" />
              </button>
              <input
                ref={counter}
                id="ds-quantity"
                aria-label={r.quantity}
                className="ds-review-quantity"
                type="number"
                inputMode="numeric"
                min="1"
                max={limit || undefined}
                step="1"
                value={raw ?? quantity}
                aria-invalid={invalid}
                aria-describedby="ds-size-note"
                disabled={locked || !selected}
                onChange={(e) => {
                  const text = e.currentTarget.value;
                  if (/^\d+$/.test(text)) setQuantity(Number(text));
                  setRaw(text);
                }}
                onBlur={() => {
                  if (!invalid) setRaw(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setRaw(null);
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
              />
              <button
                type="button"
                data-quantity="plus"
                disabled={locked || !selected || quantity >= limit}
                aria-label={r.plus}
                onClick={() => setQuantity(quantity + 1)}
              >
                <StudioIcon name="plus" />
              </button>
            </div>
            {multiple && (
              <button
                type="button"
                className="ds-remove-size"
                disabled={!selected || locked}
                data-tooltip={r.remove}
                aria-label={r.remove + " " + (selected?.label ?? "")}
                onClick={() => {
                  update(validLines.slice(1));
                  counter.current?.focus({ preventScroll: true });
                }}
              >
                <StudioIcon name="delete" />
              </button>
            )}
          </div>
          <div className="ds-size-actions">
            {multiple && (
              <select
                aria-label={r.line}
                dir="ltr"
                value={selected?.id}
                disabled={locked}
                onChange={(event) => select(event.target.value)}
              >
                {entries.map(({ id, label, quantity }) => (
                  <option value={id} key={id}>
                    {label} × {quantity.toLocaleString(locale, { useGrouping: false })}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              className="ds-add-size"
              disabled={!canAdd || locked || invalid}
              data-tooltip={remaining.length ? r.another : r.all}
              aria-haspopup="dialog"
              onClick={() => setDialog("add")}
            >
              <StudioIcon name="plus" />
              {r.another}
            </button>
          </div>
          <footer className="ds-review-actions">
            <button
              type="button"
              className="ds-review-bill"
              hidden={!!practiceOrder}
              aria-haspopup="dialog"
              data-tooltip={r.prices}
              onClick={() => setDialog("price")}
            >
              {!practiceOrder && <Costs {...costs} compact />}
            </button>
            <div className="ds-review-summary ds-accessible-help" role="status" aria-atomic="true">
              <bdi dir="ltr">
                {entries
                  .map(({ label, quantity }) => label + " × " + quantity.toLocaleString(locale))
                  .join(", ")}
              </bdi>
              {quote && " · " + pieceCount(quote.pieces, locale)}
            </div>
            <button
              type="button"
              className="ds-review-next"
              aria-haspopup="dialog"
              disabled={blocked}
              onClick={() => proceed("order")}
            >
              {r.details}
              <StudioIcon name="advance" />
            </button>
          </footer>
        </div>
      </section>
      {dialog === "add" ? (
        <AddSizeDialog
          sizes={remaining}
          locale={locale}
          onClosed={(id) => {
            closeDialog();
            if (!id) return;
            select(id, "add");
            if (remaining.length === 1)
              requestAnimationFrame(() => counter.current?.focus({ preventScroll: true }));
          }}
        />
      ) : dialog === "guide" ? (
        <SizeGuide
          locale={locale}
          sizes={sizes}
          selected={selected?.id}
          onSelect={select}
          onClosed={closeDialog}
        />
      ) : (
        dialog && (
          <ReviewDetails
            {...costs}
            mode={dialog}
            proof={proof}
            entries={entries}
            product={{ name, colorName, swatch, fit }}
            copy={copy}
            print={print}
            side={printed.length === 1 ? printed[0]! : view === "back" ? "back" : "front"}
            onEdit={onEdit}
            onClosed={closeDialog}
          />
        )
      )}
    </main>
  );
}
