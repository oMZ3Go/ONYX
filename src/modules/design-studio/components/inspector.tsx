import { destination } from "../rabbit/guide";
import Image from "next/image";
import { Icon } from "@/components/icon";
import { StudioIcon } from "./studio-icon";
import { InspectorLayout } from "./inspector-layout";
import { TransformControls } from "../editor/editor-controls";
import { LayerControls } from "../editor/layer-controls";
import { useInspectSelection, type Editor } from "../editor/use-editor";
import type { PlaceDraft } from "./placement-draft";
import { useRef, useState, useSyncExternalStore } from "react";
import { PlacementInspector, type LibraryInspection } from "./placement-inspector";
import { useStudioGuides } from "../use-studio-guides";
import { hasSeamRegistration } from "../editor/seam-mapping";
import { hoodieColors, vectorRegistration } from "../editor/garment-parts";
import { embeddedURL } from "../projects/active-resources";
import { hoodieSwatch, preloadDye } from "./garment-presentation";
import "./fabric-picker.css";
import { garmentPartCopy } from "./garment-part-copy";
import type {
  AvailableVariant,
  CatalogArtwork,
  GarmentProduct,
  LocalizedStudioProps,
} from "../types";

interface Props extends LocalizedStudioProps {
  editor: Editor;
  compact: boolean;
  section?: "properties" | "layers" | "garment";
  actionDock: HTMLDivElement | null;
  product: GarmentProduct;
  variants: readonly AvailableVariant[];
  variant: AvailableVariant;
  artwork: CatalogArtwork | undefined;
  category?: string;
  extraInspection: LibraryInspection | null;
  tab: "element" | "garment" | "layers" | "placement";
  onVariant: (id: string) => void;
  onPlace: PlaceDraft;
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
  actionDock,
  onVariant,
  onPlace,
  compact,
  section,
}: Props) {
  const inspectSelection = useInspectSelection();
  const backgroundTap = useRef<{ x: number; y: number } | null>(null);
  const [mobileDock, setMobileDock] = useState<HTMLDivElement | null>(null);
  const uploads = editor.controller.uploads;
  const garment = editor.state.project.garment;
  const vectorGarment = garment.registration === vectorRegistration;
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
  const garmentOpen = section === "garment" || (compact && tab === "garment");
  const editing = tab === "element" && hasSelection && !garmentOpen;
  return (
    <InspectorLayout
      compact={compact}
      footer={compact && editing ? <div className="ds-action-dock" ref={setMobileDock} /> : null}
      section={section === "garment" ? "properties" : section}
      tab={tab}
      properties={
        <section
          className={section === "garment" ? "ds-color-panel" : "ds-properties"}
          data-inspector-mode={garmentOpen ? "garment" : tab}
          aria-label={
            garmentOpen
              ? copy.properties.garment
              : editing
                ? copy.properties.element
                : copy.imagePreview.title
          }
          hidden={compact && tab === "layers"}
        >
          <div className="ds-property-content">
            {garmentOpen ? (
              <div className="ds-garment-settings">
                <div className="ds-garment-heading">
                  <span className="ds-garment-icon">
                    <StudioIcon name="front" />
                  </span>
                  <div>
                    <h3>{product.name[locale]}</h3>
                    <p>
                      {!vectorGarment && variant.name[locale] + " · "}
                      {copy.properties.mockup}
                    </p>
                  </div>
                </div>
                <div className="ds-mini-views">
                  {(["front", "back"] as const).map((side) => (
                    <figure key={side}>
                      <Image
                        draggable={false}
                        src={
                          embeddedURL(variant.mockups[side].originalSrc) ??
                          variant.mockups[side].src
                        }
                        width={variant.mockups[side].width}
                        height={variant.mockups[side].height}
                        unoptimized={vectorGarment}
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
                {vectorGarment ? (
                  <fieldset className="ds-fabric">
                    <legend>{copy.properties.color}</legend>
                    <div className="ds-dyes" ref={destination("color")} tabIndex={-1}>
                      {hoodieColors.map((color, index) => (
                        <button
                          key={color}
                          type="button"
                          data-hoodie-color={color}
                          aria-label={garmentPartCopy[locale].colors[color]}
                          data-tooltip={garmentPartCopy[locale].colors[color]}
                          tabIndex={garment.color === color ? 0 : -1}
                          aria-pressed={garment.color === color}
                          onPointerEnter={() => preloadDye(color, garment)}
                          onFocus={() => preloadDye(color, garment)}
                          onClick={() => editor.controller.setHoodieColor(color)}
                          onKeyDown={(event) => {
                            const { key } = event;
                            const forward = locale === "ar" ? "ArrowLeft" : "ArrowRight";
                            const backward = locale === "ar" ? "ArrowRight" : "ArrowLeft";
                            let next = index;
                            if (key === "Home") next = 0;
                            else if (key === "End") next = hoodieColors.length - 1;
                            else if (key === forward || key === "ArrowDown") next++;
                            else if (key === backward || key === "ArrowUp") next--;
                            else return;
                            event.preventDefault();
                            event.stopPropagation();
                            const target =
                              hoodieColors[(next + hoodieColors.length) % hoodieColors.length]!;
                            event.currentTarget.parentElement
                              ?.querySelector<HTMLButtonElement>(
                                '[data-hoodie-color="' + target + '"]',
                              )
                              ?.focus();
                            editor.controller.setHoodieColor(target);
                          }}
                        >
                          <i
                            style={{ backgroundColor: hoodieSwatch(color, garment) }}
                            aria-hidden="true"
                          >
                            <StudioIcon name="check" />
                          </i>
                        </button>
                      ))}
                      <span>{garmentPartCopy[locale].colors[garment.color!]}</span>
                    </div>
                  </fieldset>
                ) : (
                  <fieldset className="ds-variants">
                    <legend>{copy.properties.color}</legend>
                    {variants.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        data-tooltip={item.name[locale]}
                        aria-pressed={variant.id === item.id}
                        onClick={() => onVariant(item.id)}
                      >
                        <i style={{ backgroundColor: item.swatch }} aria-hidden="true" />
                        <span>{item.name[locale]}</span>
                        {variant.id === item.id && <span aria-hidden="true">✓</span>}
                      </button>
                    ))}
                  </fieldset>
                )}
                <p className="ds-subtle">
                  {vectorGarment
                    ? garmentPartCopy[locale].previewColors
                    : copy.properties.colorHint}
                </p>
                {compact && hasSeamRegistration(editor.state.project) && (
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
            ) : editing ? (
              <TransformControls
                editor={editor}
                copy={copy}
                locale={locale}
                actionDock={compact ? mobileDock : actionDock}
              />
            ) : tab === "placement" && item ? (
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
                compact={compact}
                copy={copy}
                locale={locale}
                editor={editor}
                onPlace={onPlace}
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
        <section
          className="ds-layers"
          aria-labelledby="ds-layers-title"
          onPointerDownCapture={(e) => {
            backgroundTap.current =
              e.isPrimary &&
              e.button === 0 &&
              e.target instanceof HTMLElement &&
              e.target.matches(
                ".ds-layers,.ds-editor-layers,.ds-layer-list,.ds-layer-heading,.ds-empty,.ds-back-group",
              )
                ? { x: e.clientX, y: e.clientY }
                : null;
          }}
          onPointerCancelCapture={() => {
            backgroundTap.current = null;
          }}
          onPointerMoveCapture={(e) => {
            const point = backgroundTap.current;
            if (point && Math.hypot(point.x - e.clientX, point.y - e.clientY) > 5)
              backgroundTap.current = null;
          }}
          onClick={(e) => {
            const point = backgroundTap.current;
            backgroundTap.current = null;
            if (e.detail > 0 && point && Math.hypot(point.x - e.clientX, point.y - e.clientY) <= 5)
              editor.controller.select(editor.state.activeSide, []);
          }}
        >
          <LayerControls editor={editor} copy={copy} locale={locale} onInspect={inspectSelection} />
        </section>
      }
    />
  );
}
