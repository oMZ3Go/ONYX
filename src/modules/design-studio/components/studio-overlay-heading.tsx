import { StudioIcon } from "./studio-icon";

type Props = {
  id: string;
  title: string;
  closeLabel: string;
  closeClassName?: string;
  onClose: () => void;
};

export function StudioOverlayHeading({ id, title, closeLabel, closeClassName, onClose }: Props) {
  return (
    <header className="ds-overlay-heading">
      <h2 id={id} dir="auto">
        {title}
      </h2>
      <button
        className={closeClassName ? `ds-overlay-close ${closeClassName}` : "ds-overlay-close"}
        type="button"
        aria-label={closeLabel}
        onClick={onClose}
      >
        <StudioIcon name="closePreview" viewBox="3 3 18 18" />
      </button>
    </header>
  );
}
