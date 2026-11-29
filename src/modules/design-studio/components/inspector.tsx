import Image from "next/image";
import { Icon } from "@/components/icon";
import { StudioIcon } from "./studio-icon";
import { InspectorLayout } from "./inspector-layout";
import { TransformControls } from "../editor/editor-controls";
import { LayerControls } from "../editor/layer-controls";
import type { Editor } from "../editor/use-editor";
import { useRef, useSyncExternalStore } from "react";
import { PlacementInspector, type LibraryInspection } from "./placement-inspector";
import { useStudioGuides } from "../use-studio-guides";
import { hasSeamRegistration } from "../editor/seam-mapping";
import type {
  AvailableVariant,
  CatalogArtwork,
  GarmentProduct,
  LocalizedStudioProps,
} from "../types";

interface Props extends LocalizedStudioProps {
  editor: Editor;
  compact: boolean;
  section?: "properties" | "layers";
  product: GarmentProduct;
  variants: readonly AvailableVariant[];
  variant: AvailableVariant;
  artwork: CatalogArtwork | undefined;
  category?: string;
  extraInspection: LibraryInspection | null;
  tab: "element" | "garment" | "layers";
  onTab: (tab: "element" | "garment" | "layers") => void;
  onVariant: (id: string) => void;
}
export function Inspector({
  editor,
  locale,
  copy,
  product,
  variants,
  variant,
  artwork,
  category,
  extraInspection,
  tab,
  onTab,
  onVariant,
  compact,
  section,
}: Props) {
  const content = useRef<HTMLDivElement>(null);
  const uploads = editor.controller.uploads;
  const collection = useSyncExternalStore(
    uploads.subscribe,
    uploads.getSnapshot,
    uploads.getSnapshot,
  );
  const uploaded =
    extraInspection?.kind === "upload"
      ? collection.find((asset) => asset.record.id === extraInspection.id)
      : undefined;
  const item =
    extraInspection?.kind === "upload"
      ? uploaded && { kind: "upload" as const, upload: uploaded }
      : (extraInspection ?? (artwork && { kind: "artwork" as const, artwork, category }));
  const [guides, setGuide] = useStudioGuides();
  const hasSelection = editor.state.selection[editor.state.activeSide].length > 0;
  return (
    <InspectorLayout
      section={section}
      tab={tab}
      properties={
        <section className="ds-properties ds-surface" aria-label={copy.properties.title}>
          <div className="ds-property-tabs" role="group" aria-label={copy.properties.title}>
            <button
              type="button"
              aria-label={copy.properties.element}
              title={copy.properties.element}
              aria-pressed={tab === "element"}
              onClick={() => onTab("element")}
            >
              <span>
                <StudioIcon name="move" />
                {copy.elementPanel.elementTab}
              </span>
            </button>
            <button
              type="button"
              aria-label={copy.properties.garment}
              title={copy.properties.garment}
              aria-pressed={tab === "garment"}
              onClick={() => onTab("garment")}
            >
              <span>
                <StudioIcon name="front" />
                {copy.elementPanel.garmentTab}
              </span>
            </button>
            <button
              className="ds-layers-tab"
              type="button"
              aria-pressed={tab === "layers"}
              title={copy.layers.title}
              onClick={() => onTab("layers")}
            >
              <span>
                <StudioIcon name="layers" />
                {copy.layers.title}
              </span>
            </button>
          </div>
          <div ref={content} className="ds-property-content" hidden={compact && tab === "layers"}>
            {tab === "garment" || tab === "layers" ? (
              <div className="ds-garment-settings">
                <div className="ds-garment-heading">
                  <span className="ds-garment-icon">
                    <StudioIcon name="front" />
                  </span>
                  <div>
                    <h3>{product.name[locale]}</h3>
                    <p>
                      {variant.name[locale]} · {copy.properties.mockup}
                    </p>
                  </div>
                </div>
                <div className="ds-mini-views">
                  {(["front", "back"] as const).map((side) => (
                    <figure key={side}>
                      <Image
                        src={variant.mockups[side].src}
                        width={variant.mockups[side].width}
                        height={variant.mockups[side].height}
                        alt=""
                        sizes="150px"
                      />
                      <figcaption>
                        <StudioIcon name={side} />
                        {copy.workspace[side]}
                      </figcaption>
                    </figure>
                  ))}
                </div>
                <fieldset className="ds-variants">
                  <legend>{copy.properties.color}</legend>
                  {variants.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      title={item.name[locale]}
                      aria-pressed={variant.id === item.id}
                      onClick={() => onVariant(item.id)}
                    >
                      <i style={{ backgroundColor: item.swatch }} aria-hidden="true" />
                      <span>{item.name[locale]}</span>
                      {variant.id === item.id && <span aria-hidden="true">✓</span>}
                    </button>
                  ))}
                </fieldset>
                <p className="ds-subtle">{copy.properties.colorHint}</p>
                {hasSeamRegistration(editor.state.project) && (
                  <label className="ds-outline-option">
                    <input
                      type="checkbox"
                      checked={guides.outline}
                      onChange={(e) => setGuide("outline", e.target.checked)}
                    />
                    {copy.seams.outline}
                  </label>
                )}
              </div>
            ) : hasSelection ? (
              <TransformControls editor={editor} copy={copy} locale={locale} />
            ) : item ? (
              <PlacementInspector
                key={
                  item.kind +
                  "/" +
                  (item.kind === "artwork"
                    ? item.artwork.id
                    : item.kind === "upload"
                      ? item.upload.record.id
                      : item.kind === "shape"
                        ? item.type
                        : item.id)
                }
                item={item}
                copy={copy}
                locale={locale}
                editor={editor}
                onPlaced={() =>
                  requestAnimationFrame(() =>
                    content.current
                      ?.querySelector<HTMLElement>(".ds-element-summary")
                      ?.focus({ preventScroll: true }),
                  )
                }
              />
            ) : (
              <div className="ds-empty">
                <Icon name="image" />
                <h3>{copy.properties.noSelection}</h3>
                <p>{copy.properties.selectHint}</p>
              </div>
            )}
          </div>
        </section>
      }
      layers={
        <section className="ds-layers ds-surface" aria-labelledby="ds-layers-title">
          <LayerControls editor={editor} copy={copy} locale={locale} />
          <div className="ds-layer-footnote">
            <StudioIcon name="eye" />
            <span>{copy.layers.separateSides}</span>
          </div>
        </section>
      }
    />
  );
}
