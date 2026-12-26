import { focusDialogButton } from "./use-studio-dialog";
import Image from "next/image";
import { Icon } from "@/components/icon";
import { formatPrice } from "@/modules/catalog/contracts";
import { StudioIcon } from "./studio-icon";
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
        <Image
          draggable={false}
          className="ds-rabbit"
          src="/brand/onyx-rabbit.png"
          alt=""
          width={205}
          height={318}
          unoptimized
        />
        <div>
          <strong>{product.name[locale]}</strong>
          <p>
            {variant.price ? formatPrice(variant.price, locale) : copy.workflow.priceUnavailable}
          </p>
        </div>
      </div>
      <ol className="ds-steps" aria-label={copy.workflow.steps}>
        {(["design", "review", "order"] as const).map((step, index) => (
          <li
            aria-disabled={index === 2 || undefined}
            key={step}
            aria-current={index === 0 ? "step" : undefined}
          >
            <span>{index + 1}</span>
            <span>{copy.workflow[step]}</span>
          </li>
        ))}
      </ol>
      <div className="ds-workflow-actions">
        <button
          type="button"
          className="ds-save"
          onClickCapture={focusDialogButton}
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
          disabled={save.state === "saving"}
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
