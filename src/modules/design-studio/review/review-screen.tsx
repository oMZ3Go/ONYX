import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { formatPrice, type DisplayPrice } from "@/modules/catalog/contracts";
import { StudioIcon } from "../components/studio-icon";
import { garmentPartCopy } from "../components/garment-part-copy";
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
  quote?: { revision: number; sizeId: string; quantity: number; total: DisplayPrice };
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
  const [zoom, setZoom] = useState(1);
  const [guide, setGuide] = useState(false);
  const [missing, setMissing] = useState(false);
  const [raw, setRaw] = useState<string | null>(null);
  const sizes = reviewSizes(project, locale, editor.catalog);
  const selected = sizes.find((s) => s.id === project.garment.sizeId && s.available);
  const quantity = reviewQuantity(project);
  const invalid = raw !== null && (!/^\d+$/.test(raw) || !isQuantity(Number(raw)));
  const title = useRef<HTMLHeadingElement>(null),
    preview = useRef<HTMLDivElement>(null),
    options = useRef<HTMLFieldSetElement>(null),
    save = useRef<HTMLButtonElement>(null);
  const color = project.garment.color ?? "black";
  const colorName = garmentPartCopy[locale].colors[color];
  const showPrice =
    quote &&
    quote.revision === project.revision &&
    quote.sizeId === selected?.id &&
    quote.quantity === quantity;
  const step = copy.workflow;
  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, []);
  useLayoutEffect(() => {
    const el = preview.current;
    if (!el) return;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  }, [zoom, view, proof]);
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
        <div className="ds-review-grid">
          <section className="ds-review-stage" aria-label={w.preview}>
            <div
              className="ds-review-preview"
              dir="ltr"
              ref={preview}
              aria-busy={!proof}
              tabIndex={zoom > 1 ? 0 : undefined}
              aria-label={w.preview}
            >
              {proof?.urls ? (
                <div
                  data-both={view === "both"}
                  className="ds-review-faces"
                  style={{ "--review-zoom": zoom } as CSSProperties}
                >
                  {faces.map(
                    (side) =>
                      (view === side || view === "both") && (
                        <figure key={side}>
                          <Image
                            unoptimized
                            draggable={false}
                            src={proof.urls![side]}
                            width={1774}
                            height={887}
                            alt={product.name[locale] + " · " + colorName + " · " + w[side]}
                            loading="eager"
                          />
                          {view === "both" && <figcaption>{w[side]}</figcaption>}
                        </figure>
                      ),
                  )}
                </div>
              ) : (
                <div className="ds-review-loading" role="status" dir="auto">
                  <StudioIcon name="garmentOutline" />
                  {proof ? (
                    <button type="button" onClick={retry}>
                      <StudioIcon name="reset" />
                      {r.retry}
                    </button>
                  ) : (
                    r.check
                  )}
                </div>
              )}
            </div>
            <div className="ds-review-controls">
              <div role="group" aria-label={w.view}>
                {([...faces, "both"] as const).map((f) => (
                  <button
                    type="button"
                    key={f}
                    aria-pressed={view === f}
                    data-face={f}
                    onClick={() => {
                      setView(f);
                      setZoom(1);
                    }}
                  >
                    {f === "both" ? w.bothShort : w[f]}
                  </button>
                ))}
              </div>
              <div role="group" dir="ltr" aria-label={w.zoom}>
                <button
                  type="button"
                  aria-label={w.zoomOut}
                  disabled={zoom === 1}
                  onClick={() => setZoom(zoom - 0.5)}
                >
                  <StudioIcon name="minus" />
                </button>
                <button type="button" title={w.fit} aria-label={w.fit} onClick={() => setZoom(1)}>
                  <StudioIcon name="fit" />
                  <span>{zoom * 100}%</span>
                </button>
                <button
                  type="button"
                  aria-label={w.zoomIn}
                  disabled={zoom === 3}
                  onClick={() => setZoom(zoom + 0.5)}
                >
                  <StudioIcon name="plus" />
                </button>
              </div>
            </div>
          </section>
          <section className="ds-review-options ds-surface">
            <header>
              <h2 ref={title} tabIndex={-1} id="ds-review-heading">
                {step.review}
              </h2>
              <p>
                <strong>{product.name[locale]}</strong>{" "}
                <span className="ds-review-color" data-color={color}>
                  {colorName}
                </span>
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
                {r.guide}
              </button>
              <div className="ds-size-list">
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
              <small>{r.preview}</small>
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
            <details className="ds-review-summary">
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
                      <StudioIcon name="editText" />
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
            <p className="ds-review-availability">
              {showPrice
                ? r.total + " · " + formatPrice(quote.total, locale)
                : step.priceUnavailable}{" "}
              · {r.pending}
            </p>
          </section>
        </div>
      </div>
      <footer className="ds-review-actions">
        <button className="ds-review-edit" type="button" onClick={() => onEdit()}>
          <StudioIcon name="editText" />
          {r.edit}
        </button>
        <button
          className="ds-review-save"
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
          <StudioIcon name="bookmark" />
          {projects.status === "saving" ? copy.saveStates.saving : r.save}
        </button>
      </footer>
      {guide && <SizeGuide locale={locale} sizes={sizes} onClosed={() => setGuide(false)} />}
    </main>
  );
}
