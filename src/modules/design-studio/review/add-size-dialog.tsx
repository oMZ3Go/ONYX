import { useId, useState } from "react";
import type { Locale } from "@/i18n/config";
import { StudioOverlayHeading } from "../components/studio-overlay-heading";
import { clickedBackdrop, useStudioDialog } from "../components/use-studio-dialog";
import type { ReviewSize } from "./sizes";
import { reviewCopy } from "./copy";

export function AddSizeDialog({
  locale,
  sizes,
  onClosed,
}: {
  locale: Locale;
  sizes: readonly ReviewSize[];
  onClosed: (id?: string) => void;
}) {
  const title = useId();
  const labels = reviewCopy[locale];
  const [open, setOpen] = useState(true);
  const [choice, setChoice] = useState<string>();
  const close = () => setOpen(false);
  const ref = useStudioDialog(open, () => onClosed(choice));
  return (
    <dialog
      ref={ref}
      className="ds-overlay ds-add-dialog"
      aria-labelledby={title}
      data-open={open}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (clickedBackdrop(event)) close();
      }}
    >
      <StudioOverlayHeading
        title={labels.another}
        id={title}
        closeLabel={labels.dismiss}
        icon="ruler"
        onClose={close}
      />
      <div className="ds-add-choices" dir="ltr">
        {sizes.map(({ id, label }) => (
          <button
            type="button"
            key={id}
            data-add={id}
            onClick={() => {
              if (!open) return;
              setChoice(id);
              close();
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <footer className="ds-overlay-footer">
        <button type="button" onClick={close}>
          {labels.cancel}
        </button>
      </footer>
    </dialog>
  );
}
