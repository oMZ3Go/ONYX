import Image from "next/image";
import { useId, useState } from "react";
import { formatPrice, type DisplayPrice } from "@/modules/catalog/contracts";
import { StudioIcon } from "../components/studio-icon";
import { StudioOverlayHeading } from "../components/studio-overlay-heading";
import { clickedBackdrop, useStudioDialog } from "../components/use-studio-dialog";
import type { LocalizedStudioProps, Side } from "../types";
import { pieceCount, reviewCopy } from "./copy";
import type { ReviewQuote } from "./pricing";
import type { Proof } from "./use-review-proof";

export type DetailView = "design" | "order" | "price";
type CostsProps = Pick<LocalizedStudioProps, "locale"> & {
  printed: boolean;
  quote: ReviewQuote | null;
  compact?: boolean;
};

export function Costs({ locale, printed, quote, compact }: CostsProps) {
  const r = reviewCopy[locale];
  const money = (price: DisplayPrice) => formatPrice(price, locale);
  const amount = quote?.subtotal ? money(quote.subtotal) : r.pricePending;
  return (
    <span className="ds-costs" data-compact={!!compact}>
      {quote?.subtotal && (
        <>
          {quote.garment && (
            <span>
              <span>{r.garment}</span>
              <bdi>{money(quote.garment)}</bdi>
            </span>
          )}
          {printed && quote.printing && (
            <span>
              <span>{r.printing}</span>
              <bdi>{money(quote.printing)}</bdi>
            </span>
          )}
        </>
      )}
      <span className="ds-review-total">
        <strong>{r.total}</strong>
        <span
          className="ds-review-availability"
          data-unpriced={!quote?.subtotal}
          aria-live={compact ? "polite" : undefined}
        >
          <bdi key={amount}>{amount}</bdi>
          {quote?.converted && (
            <small>
              <bdi>{money(quote.converted)}</bdi>
            </small>
          )}
        </span>
        {compact && <StudioIcon name="chevron" />}
      </span>
    </span>
  );
}

interface Props extends CostsProps {
  mode: DetailView;
  product: { name: string; colorName: string; swatch: string; fit?: string };
  entries: readonly { id: string; label: string; quantity: number }[];
  proof?: Proof;
  copy: LocalizedStudioProps["copy"];
  print: string;
  side: Side;
  onEdit: (side?: Side, id?: string) => void;
  onClosed: () => void;
}

export function ReviewDetails({
  mode,
  product,
  entries,
  proof,
  onEdit,
  onClosed,
  print,
  side,
  copy,
  ...costs
}: Props) {
  const { locale, printed } = costs;
  const r = reviewCopy[locale];
  const total = entries.reduce((sum, line) => sum + line.quantity, 0);
  const title = useId();
  const [open, setOpen] = useState(true);
  const [index, setIndex] = useState(0);
  const ref = useStudioDialog(open, onClosed);
  const close = () => setOpen(false);
  const design = mode === "design";
  const issue = proof?.issues[index];
  const count = proof?.issues.length ?? 0;
  return (
    <dialog
      ref={ref}
      className="ds-overlay ds-review-dialog"
      aria-labelledby={title}
      data-mode={mode}
      data-open={open}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (clickedBackdrop(e)) close();
      }}
    >
      <StudioOverlayHeading
        title={design ? r.overview : mode === "order" ? r.order : r.prices}
        id={title}
        closeLabel={r.dismiss}
        icon={design ? "layers" : "garmentOutline"}
        onClose={close}
      />
      <div className={design ? "ds-detail-body" : "ds-order-body"}>
        {design ? (
          <>
            {!printed && proof?.ink && <p className="ds-empty-design">{r.empty}</p>}
            {(["front", "back"] as const).map((side) => {
              const ink = proof?.ink?.[side];
              return (
                <button
                  className="ds-ink-row"
                  key={side}
                  type="button"
                  aria-label={r.edit + " · " + copy.workspace[side]}
                  onClick={() => onEdit(side)}
                >
                  <strong>{copy.workspace[side]}</strong>
                  <span>
                    {!ink
                      ? "—"
                      : ink.layers
                        ? r.layers + " · " + ink.layers.toLocaleString(locale)
                        : !printed || ink.incoming
                          ? ""
                          : r.empty}
                    {ink?.incoming && (ink.layers ? " + " : "") + r.wrap}
                  </span>
                  <StudioIcon name="pencil" />
                </button>
              );
            })}
            {issue && (
              <div className="ds-issue-page">
                <button type="button" onClick={() => onEdit(issue.side, issue.id)}>
                  <StudioIcon name="notice" />
                  {issue.side && copy.workspace[issue.side] + " · "}
                  {r[issue.code]}
                  <StudioIcon name="pencil" />
                </button>
                {count > 1 && (
                  <div>
                    <button
                      type="button"
                      disabled={!index}
                      aria-label={r.previous}
                      onClick={() => setIndex(index - 1)}
                    >
                      <StudioIcon name="chevron" />
                    </button>
                    <bdi dir="ltr">
                      {index + 1} / {count}
                    </bdi>
                    <button
                      type="button"
                      disabled={index >= count - 1}
                      aria-label={r.next}
                      onClick={() => setIndex(index + 1)}
                    >
                      <StudioIcon name="chevron" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="ds-order-design">
              {proof?.urls && (
                <div className="ds-order-thumb">
                  <Image
                    unoptimized
                    draggable={false}
                    src={proof.urls[side]}
                    width={180}
                    height={90}
                    alt={product.name + " · " + copy.workspace[side]}
                  />
                </div>
              )}
              <div>
                <h3>{product.name}</h3>
                <p className="ds-review-color">
                  <i style={{ background: product.swatch }} />
                  {product.colorName}
                  {product.fit && <span>{product.fit}</span>}
                </p>
                {printed && <p className="ds-print-placement">{print}</p>}
              </div>
            </div>
            {entries.length ? (
              <table className="ds-order-sizes">
                <thead>
                  <tr>
                    <th scope="col">{r.size}</th>
                    <th scope="col">{r.quantity}</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map(({ id, label, quantity }) => (
                    <tr key={id}>
                      <th scope="row">
                        <bdi>{label}</bdi>
                      </th>
                      <td>
                        <bdi>{quantity.toLocaleString(locale)}</bdi>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={2}>{pieceCount(total, locale)}</td>
                  </tr>
                </tfoot>
              </table>
            ) : (
              <p>{r.choose}</p>
            )}
            <div className="ds-order-costs">
              <Costs {...costs} />
            </div>
          </>
        )}
      </div>
      <footer className="ds-overlay-footer">
        {mode === "order" && <p>{r.pending}</p>}
        <button type="button" className="ds-overlay-primary" onClick={close}>
          <StudioIcon name="advance" />
          {r.back}
        </button>
      </footer>
    </dialog>
  );
}
