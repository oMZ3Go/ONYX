import { focusDialogButton } from "../components/use-studio-dialog";
import { ReviewStage } from "./review-stage";
import { hoodieSwatch } from "../components/garment-presentation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { formatPrice, type DisplayPrice } from "@/modules/catalog/contracts";
import { StudioIcon } from "../components/studio-icon";
import { garmentPartCopy } from "../components/garment-part-copy";
import type { EditorProject } from "../editor/document";
import type { Editor } from "../editor/use-editor";
import type { ProjectWorkspace } from "../projects/use-project-workspace";
import type { GarmentProduct, LocalizedStudioProps, Side, ViewMode } from "../types";
import { reviewSizes, reviewQuantity, isQuantity } from "./sizes";
import { reviewCopy } from "./copy";
import { SizeGuide } from "./size-guide";
import { useReviewProof } from "./use-review-proof";
import "./review.css";

const faces = ["front", "back"] as const;
interface ReviewProps extends LocalizedStudioProps {
  editor: Editor;
  product: GarmentProduct;
  projects: ProjectWorkspace;
  onEdit: (side?: Side, id?: string) => void;
  // Only a validated quote for this exact configuration may be displayed.
  quote?: {
    projectId: string;
    revision: number;
    garment: EditorProject["garment"];
    quantity: number;
    total: DisplayPrice;
  };
}

export function ReviewScreen({
  editor,
  product,
  projects,
  copy,
  locale,
  onEdit,
  quote,
}: ReviewProps) {
  const {
    controller,
    state: { project },
  } = editor;
  const r = reviewCopy[locale],
    w = copy.workspace;
  const { proof, retry } = useReviewProof(editor);
  const [view, setView] = useState<ViewMode>(editor.state.view);

  const [guide, setGuide] = useState(false);
  const [missing, setMissing] = useState(false);
  const [raw, setRaw] = useState<string | null>(null);
  const sizes = reviewSizes(project, locale, editor.catalog);
  const selected = sizes.find((s) => s.id === project.garment.sizeId && s.available);
  const quantity = reviewQuantity(project);
  const invalid = raw !== null && (!/^\d+$/.test(raw) || !isQuantity(Number(raw)));
  const counter = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null),
    options = useRef<HTMLFieldSetElement>(null),
    save = useRef<HTMLButtonElement>(null);
  const color = project.garment.color ?? "black";
  const colorName = garmentPartCopy[locale].colors[color];
  const showPrice =
    quote &&
    selected &&
    quote.projectId === project.id &&
    quote.revision === project.revision &&
    quote.garment.productId === project.garment.productId &&
    quote.garment.variantId === project.garment.variantId &&
    quote.garment.color === project.garment.color &&
    quote.garment.material === project.garment.material &&
    quote.garment.registration === project.garment.registration &&
    quote.garment.sizeId === selected.id &&
    quote.quantity === quantity;
  const step = copy.workflow;
  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, []);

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
  function setQuantity(next: number) {
    if (!isQuantity(next)) return;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      counter.current?.animate(
        [
          { opacity: 0.6, transform: "translateY(" + (next > quantity ? 2 : -2) + "px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 145, easing: "ease-out" },
      );
    controller.setReview(selected?.id ?? null, next);
    setRaw(null);
  }
  const locked = !!projects.busy || !!projects.prompt;
  return (
    <main className="ds-review" id="main-content" aria-labelledby="ds-review-heading">
      <nav className="ds-review-progress" aria-label={step.steps}>
        <ol>
          <li>
            <button type="button" onClick={() => onEdit()}>
              <span>
                <StudioIcon name="check" />
              </span>
              {step.design}
            </button>
          </li>
          <li aria-current="step">
            <span>2</span>
            {step.review}
          </li>
          <li className="ds-review-order" aria-disabled="true" title={r.pending}>
            <span>3</span>
            {step.order}
          </li>
        </ol>
      </nav>
      <div className="ds-review-scroll">
        <div className="ds-review-title">
          <h1 ref={title} tabIndex={-1} id="ds-review-heading">
            {r.heading}{" "}
            <span>
              {r.accent}
              <svg aria-hidden="true" viewBox="0 0 160 16" preserveAspectRatio="none">
                <path
                  fill="currentColor"
                  d="M1 9Q85-5 159 7l-14 1 11 3Q84 3 6 14l5-3-11 2 7-4ZM11 16Q81 5 148 12Q83 8 11 16Z"
                />
              </svg>
            </span>
          </h1>
          <button
            className="ds-review-edit"
            type="button"
            aria-label={r.edit}
            onClick={() => onEdit()}
          >
            <StudioIcon name="pencil" />
            <span>{r.edit}</span>
          </button>
        </div>
        <div className="ds-review-grid">
          <ReviewStage
            view={view}
            setView={setView}
            proof={proof}
            retry={retry}
            name={product.name[locale] + " · " + colorName}
            copy={copy}
            locale={locale}
          />
          <section className="ds-review-options">
            <header>
              <h2>{product.name[locale]}</h2>
              <p className="ds-review-color" data-color={color}>
                <i style={{ background: hoodieSwatch(color, project.garment) }} />
                {colorName}
              </p>
            </header>
            <fieldset ref={options} disabled={locked} className="ds-size-field">
              <legend>{r.size}</legend>
              <button
                type="button"
                className="ds-size-guide"
                aria-haspopup="dialog"
                onClick={() => setGuide(true)}
              >
                <StudioIcon name="ruler" />
                {r.guide}
              </button>
              <div dir="ltr" className="ds-size-list">
                {sizes.map((size) => (
                  <label key={size.id}>
                    <input
                      type="radio"
                      name="review-size"
                      data-size={size.id}
                      disabled={!size.available}
                      checked={selected?.id === size.id}
                      value={size.id}
                      onChange={() => {
                        controller.setReview(size.id, quantity);
                        setMissing(false);
                      }}
                    />
                    <bdi>{size.label}</bdi>
                  </label>
                ))}
              </div>
              {!selected && (missing || project.garment.sizeId !== null) && (
                <p role="alert">{project.garment.sizeId ? r.removed : r.choose}</p>
              )}
              {selected?.measurements ? (
                <small>
                  {(["chest", "length"] as const)
                    .filter((k) => selected.measurements?.[k] !== undefined)
                    .map(
                      (k) =>
                        r[k] + " " + selected.measurements![k] + " " + selected.measurements!.unit,
                    )
                    .join(" · ")}
                </small>
              ) : (
                <small>{r.preview}</small>
              )}
            </fieldset>
            <div className="ds-quantity-row">
              <label htmlFor="ds-quantity">{r.quantity}</label>
              <div dir="ltr" role="group" aria-label={r.quantity}>
                <button
                  type="button"
                  data-quantity="minus"
                  disabled={locked || quantity <= 1}
                  aria-label={r.minus}
                  onClick={() => setQuantity(quantity - 1)}
                >
                  <StudioIcon name="minus" />
                </button>
                <input
                  ref={counter}
                  id="ds-quantity"
                  className="ds-review-quantity"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  value={raw ?? quantity}
                  aria-invalid={invalid}
                  aria-describedby={invalid ? "ds-quantity-error" : undefined}
                  disabled={locked}
                  onChange={(e) => {
                    const value = e.currentTarget.value;
                    setRaw(value);
                    if (/^\d+$/.test(value) && isQuantity(Number(value)))
                      controller.setReview(selected?.id ?? null, Number(value));
                  }}
                  onBlur={() => {
                    if (!invalid) setRaw(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setRaw(null);
                  }}
                />
                <button
                  type="button"
                  data-quantity="plus"
                  disabled={locked || !isQuantity(quantity + 1)}
                  aria-label={r.plus}
                  onClick={() => setQuantity(quantity + 1)}
                >
                  <StudioIcon name="plus" />
                </button>
              </div>
            </div>
            {invalid && (
              <p id="ds-quantity-error" role="alert">
                {r.invalid}
              </p>
            )}
            <details className="ds-review-summary" open>
              <summary>
                {r.overview}
                <span>
                  {selected && (
                    <bdi>
                      {selected.label} × {quantity.toLocaleString(locale)}
                    </bdi>
                  )}
                  <StudioIcon name="chevron" />
                </span>
              </summary>
              {faces.map((side) => {
                const count = proof?.ink?.[side].layers ?? 0;
                const wrapped = proof?.ink?.[side].incoming;
                return (
                  <div key={side}>
                    <strong>{w[side]}</strong>
                    <span>
                      {!proof?.ink
                        ? "—"
                        : count
                          ? r.layers + " · " + count.toLocaleString(locale)
                          : wrapped
                            ? ""
                            : r.empty}
                      {wrapped && (count ? " + " : "") + r.wrap}
                    </span>
                    <button
                      type="button"
                      aria-label={r.edit + " · " + w[side]}
                      onClick={() => onEdit(side)}
                    >
                      <StudioIcon name="pencil" />
                    </button>
                  </div>
                );
              })}
            </details>
            {!!proof?.issues.length && (
              <section className="ds-review-issues" aria-label={r.inspect}>
                {proof.issues.map((issue, index) => (
                  <button
                    type="button"
                    data-level={issue.level}
                    key={index}
                    onClick={() => onEdit(issue.side, issue.id)}
                  >
                    <StudioIcon name="notice" />
                    <span>
                      {issue.side ? w[issue.side] + " · " : ""}
                      {r[issue.code]}
                    </span>
                    <StudioIcon name="editText" />
                  </button>
                ))}
              </section>
            )}
            <footer className="ds-review-actions">
              <button
                className="ds-review-save"
                onClickCapture={focusDialogButton}
                type="button"
                ref={save}
                disabled={locked || !proof?.urls || invalid}
                onClick={() => {
                  if (!selected) {
                    setMissing(true);
                    options.current?.querySelector<HTMLInputElement>("input:enabled")?.focus();
                    return;
                  }
                  projects.save(false, view);
                }}
              >
                {projects.status === "saving" ? copy.saveStates.saving : r.save}
                <StudioIcon name={projects.status === "saved" ? "check" : "advance"} />
              </button>
              <p className="ds-review-availability">
                {showPrice
                  ? r.total + " · " + formatPrice(quote.total, locale)
                  : step.priceUnavailable}{" "}
                · {r.pending}
              </p>
            </footer>
          </section>
        </div>
      </div>
      {guide && (
        <SizeGuide
          locale={locale}
          sizes={sizes}
          selected={selected?.id}
          onSelect={(id) => {
            controller.setReview(id, quantity);
            setMissing(false);
          }}
          onClosed={() => setGuide(false)}
        />
      )}
    </main>
  );
}
