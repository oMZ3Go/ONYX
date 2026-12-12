import Image from "next/image";
import { Icon } from "@/components/icon";
import { formatPrice } from "@/modules/catalog/contracts";
import { StudioIcon } from "./studio-icon";
import { embeddedURL } from "../projects/active-resources";
import type {
  AvailableVariant,
  GarmentProduct,
  LocalizedStudioProps,
  SaveLifecycle,
} from "../types";

export function WorkflowBar({
  locale,
  copy,
  product,
  variant,
  onReview,
  reviewing,
  save = { state: "notSaved" },
}: LocalizedStudioProps & {
  product: GarmentProduct;
  variant: AvailableVariant;
  onReview: () => void;
  reviewing: boolean;
  save?: SaveLifecycle;
}) {
  return (
    <footer className="ds-workflow" inert={reviewing}>
      <div className="ds-workflow-product">
        <span className="ds-product-thumbnail">
          <Image
            src={embeddedURL(variant.mockups.front.originalSrc) ?? variant.mockups.front.src}
            width={variant.mockups.front.width}
            height={variant.mockups.front.height}
            unoptimized={variant.mockups.front.originalSrc.endsWith(".webp")}
            alt=""
            sizes="84px"
          />
        </span>
        <div>
          <strong>{product.name[locale]}</strong>
          <p>
            {variant.price ? formatPrice(variant.price, locale) : copy.workflow.priceUnavailable}
          </p>
        </div>
      </div>
      <ol className="ds-steps" aria-label={copy.workflow.steps}>
        {(["design", "review", "order"] as const).map((step, index) => (
          <li key={step} aria-current={index === 0 ? "step" : undefined}>
            <span>{index + 1}</span>
            <span>{copy.workflow[step]}</span>
          </li>
        ))}
      </ol>
      <div className="ds-workflow-actions">
        <button
          type="button"
          className="ds-save"
          disabled={!save.onSave || save.state === "saving"}
          aria-busy={save.state === "saving"}
          onClick={save.onSave}
        >
          <StudioIcon name="bookmark" />
          <span>{save.state === "saving" ? copy.saveStates.saving : copy.workflow.save}</span>
        </button>
        <button
          type="button"
          className="ds-continue"
          onClick={onReview}
          aria-describedby="ds-workflow-note"
        >
          <span>{copy.workflow.continue}</span>
          <Icon name="arrow" className="directional" />
        </button>
      </div>
      <p id="ds-workflow-note" className="ds-accessible-help">
        {copy.workflow.review}
      </p>
    </footer>
  );
}
