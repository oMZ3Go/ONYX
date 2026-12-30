import { garmentOutlinePath, garmentPartPath } from "../editor/vector-hoodie";
import { StudioIcon } from "../components/studio-icon";
import { useId, useState } from "react";
import type { Locale } from "@/i18n/config";
import { useStudioDialog, clickedBackdrop } from "../components/use-studio-dialog";
import { StudioOverlayHeading } from "../components/studio-overlay-heading";
import { reviewCopy } from "./copy";
import { centimeter, type ReviewSize } from "./sizes";

export function SizeGuide({
  sizes,
  locale,
  onClosed,
  selected,
  onSelect,
}: {
  sizes: readonly ReviewSize[];
  locale: Locale;
  onClosed: () => void;
  selected?: string;
  onSelect: (id: string) => void;
}) {
  const labels = reviewCopy[locale];
  const [choice, setChoice] = useState(selected);
  const [page, setPage] = useState(0);
  const title = useId();
  const [open, setOpen] = useState(true);
  const ref = useStudioDialog(open, onClosed);
  const close = () => setOpen(false);
  const fields = (["chest", "length", "sleeve", "shoulder"] as const).filter((key) =>
    sizes.some((size) => (size.measurements?.[key] ?? 0) > 0),
  );
  return (
    <dialog
      ref={ref}
      className="ds-overlay ds-size-dialog"
      data-open={open}
      aria-labelledby={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (clickedBackdrop(e)) close();
      }}
    >
      <StudioOverlayHeading
        title={labels.guide}
        id={title}
        closeLabel={labels.close}
        icon="garmentOutline"
        onClose={close}
      />
      <div className="ds-size-body" data-measured={!!fields.length}>
        <svg
          viewBox="0 0 310 165"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeLinejoin="round"
          strokeWidth="1.5"
        >
          <defs>
            <marker
              id={title + "-arrow"}
              markerWidth="5"
              markerHeight="5"
              refX="4"
              refY="2.5"
              orient="auto-start-reverse"
            >
              <path d="M0 0L5 2.5 0 5Z" fill="currentColor" stroke="none" />
            </marker>
          </defs>
          <g transform="translate(0 5) scale(.17475)" strokeWidth="7">
            <path d={garmentOutlinePath("front")} fill="var(--ds-selection-fill)" />
            <path
              d={
                garmentPartPath("front", "hood") +
                " " +
                garmentPartPath("front", "pocket") +
                " " +
                garmentPartPath("front", "waistband")
              }
              opacity=".6"
            />
          </g>
          {[
            "M106 91H204",
            "M218 43V157",
            ...(fields.includes("sleeve") ? ["M217 32 300 90"] : []),
          ].map((d) => (
            <path
              key={d}
              d={d}
              markerStart={"url(#" + title + "-arrow)"}
              markerEnd={"url(#" + title + "-arrow)"}
            />
          ))}
        </svg>
        <p>
          {labels.chest} ↔ · {labels.length} ↕
        </p>
        {!fields.length && <p className="ds-measuring-hint">{labels.how}</p>}
        {fields.length ? (
          <div className="ds-size-chart">
            <table>
              <caption className="ds-accessible-help">{labels.measure}</caption>
              <thead>
                <tr>
                  <th scope="col">{labels.cm}</th>
                  {fields.slice(page, page + 2).map((key) => (
                    <th key={key} scope="col">
                      {labels[key]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sizes.map(({ id, label, measurements: m }) => (
                  <tr key={id} data-selected={choice === id}>
                    <th scope="row">{label}</th>
                    {fields.slice(page, page + 2).map((key) => (
                      <td key={key}>
                        {m?.[key] !== undefined && m[key] > 0 ? (
                          <bdi>{centimeter(m[key], m.unit, locale)}</bdi>
                        ) : (
                          "—"
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {fields.length > 2 && (
              <button type="button" onClick={() => setPage(page === 0 ? 2 : 0)}>
                {page === 0 ? labels.next : labels.previous}
              </button>
            )}
          </div>
        ) : (
          <p className="ds-measurements-unavailable">{labels.missing}</p>
        )}
        <div className="ds-size-list" dir="ltr">
          {sizes.map((s) => (
            <label key={s.id}>
              <input
                type="radio"
                name="guide-size"
                value={s.id}
                disabled={!s.available}
                checked={choice === s.id}
                onChange={() => setChoice(s.id)}
              />
              <bdi>{s.label}</bdi>
            </label>
          ))}
        </div>
      </div>
      <footer className="ds-overlay-footer">
        <button
          type="button"
          className="ds-overlay-primary"
          disabled={!sizes.some((s) => s.id === choice && s.available)}
          onClick={() => {
            if (choice) {
              onSelect(choice);
              close();
            }
          }}
        >
          <StudioIcon name="check" />
          {labels.useSize}
          {choice && " · " + sizes.find((s) => s.id === choice)?.label}
        </button>
      </footer>
    </dialog>
  );
}
