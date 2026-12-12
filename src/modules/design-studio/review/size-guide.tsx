import { useId, useState } from "react";
import type { Locale } from "@/i18n/config";
import { useStudioDialog, clickedBackdrop } from "../components/use-studio-dialog";
import { StudioOverlayHeading } from "../components/studio-overlay-heading";
import { reviewCopy } from "./copy";
import type { ReviewSize } from "./sizes";

export function SizeGuide({
  sizes,
  locale,
  onClosed,
}: {
  sizes: readonly ReviewSize[];
  locale: Locale;
  onClosed: () => void;
}) {
  const labels = reviewCopy[locale];
  const title = useId();
  const [open, setOpen] = useState(true);
  const ref = useStudioDialog(open, onClosed);
  const close = () => setOpen(false);
  const fields = (["chest", "length", "sleeve", "shoulder"] as const).filter((key) =>
    sizes.some((size) => size.measurements?.[key] !== undefined),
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
      <div className="ds-size-body">
        <svg
          viewBox="0 0 310 165"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeLinejoin="round"
          strokeWidth="1.5"
        >
          <path
            d="M127 25 Q130 5 155 5Q180 5 183 25L216 43 295 102 278 125 213 87 213 155 97 155 97 87 32 125 15 102 94 43Z"
            fill="var(--ds-section-heading)"
          />
          <path d="M127 25Q152 40 183 25L155 58ZM97 87 94 43M213 87 216 43M97 142H213M32 89 49 115M278 89 261 115" />
          <path
            d="M105 81H205M105 77V85M205 77V85M110 42V137M106 42H114M106 137H114M223 37L300 94M220 41 226 33M297 98 303 90"
            stroke="var(--ds-icon-accent)"
            strokeWidth="2"
          />
        </svg>
        {fields.length ? (
          <table>
            <caption>{labels.measure}</caption>
            <thead>
              <tr>
                <th scope="col">{labels.size}</th>
                {fields.map((key) => (
                  <th key={key} scope="col">
                    {labels[key]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sizes.map(({ id, label, measurements: m }) => (
                <tr key={id}>
                  <th scope="row">{label}</th>
                  {fields.map((key) => (
                    <td key={key}>
                      {m?.[key] !== undefined ? (
                        <bdi>
                          {m[key].toLocaleString(locale)} {m.unit}
                        </bdi>
                      ) : (
                        "—"
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="ds-measurements-unavailable">{labels.missing}</p>
        )}
      </div>
    </dialog>
  );
}
