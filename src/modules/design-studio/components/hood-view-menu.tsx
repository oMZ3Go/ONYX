import type { HoodView } from "../editor/hood-view";
import { StudioIcon } from "./studio-icon";

export function HoodToggle({
  ar,
  value,
  onChange,
  review = false,
}: {
  ar: boolean;
  value: HoodView;
  onChange: (value: "hidden" | "natural") => void;
  review?: boolean;
}) {
  const shown = value !== "hidden";
  const hint = shown ? (ar ? "إخفاء الطاقية" : "Hide hood") : ar ? "إظهار الطاقية" : "Show hood";
  return (
    <button
      id={review ? "ds-review-hood" : "ds-hood-view"}
      type="button"
      className={"ds-hood-view ds-hood-" + (shown ? "natural" : "hidden")}
      aria-label={ar ? "عرض الطاقية" : "Hood visibility"}
      aria-pressed={shown}
      title={hint}
      data-tooltip={hint}
      onClick={() => onChange(shown ? "hidden" : "natural")}
    >
      <StudioIcon name={shown ? "hoodView" : "hoodHidden"} />
    </button>
  );
}
