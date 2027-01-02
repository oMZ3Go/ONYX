import type { ComponentProps } from "react";
import { StudioIcon } from "./studio-icon";

type Props = {
  id: string;
  title: string;
  icon?: ComponentProps<typeof StudioIcon>["name"];
  closeLabel: string;
  closeClassName?: string;
  onClose: () => void;
};

export function StudioOverlayHeading({
  id,
  title,
  icon,
  closeLabel,
  closeClassName,
  onClose,
}: Props) {
  return (
    <header className="ds-overlay-heading">
      <h2 id={id} dir="auto">
        {icon && <StudioIcon name={icon} />}
        {title}
      </h2>
      <button
        className={
          closeClassName
            ? `ds-overlay-close ds-dismiss ${closeClassName}`
            : "ds-overlay-close ds-dismiss"
        }
        type="button"
        data-tooltip={closeLabel}
        aria-label={closeLabel}
        onClick={onClose}
      >
        <StudioIcon name="closePreview" />
      </button>
    </header>
  );
}
