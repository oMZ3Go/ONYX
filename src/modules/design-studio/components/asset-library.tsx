import { ArtworkCategories, focusCategory } from "./artwork-categories";
import { AddButton } from "./add-button";
import Image from "next/image";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { hoodieSwatch } from "./garment-presentation";
import { garmentPartCopy } from "./garment-part-copy";
import { StudioIcon } from "./studio-icon";
import { UploadLibrary } from "./upload-library";
import { TextLibrary } from "./text-library";
import type { PlaceDraft, VectorInspection } from "./placement-draft";
import { ImagePreview, type PreviewImage } from "./image-preview";
import { VectorLibrary } from "./vector-library";
import type { Editor } from "../editor/use-editor";
import { ProjectLibrary } from "../projects/project-library";
import type { ProjectWorkspace } from "../projects/use-project-workspace";
import type {
  CatalogArtwork,
  LibrarySection,
  LocalizedStudioProps,
  Side,
  StudioCatalog,
  WorkspaceState,
} from "../types";

interface Props extends LocalizedStudioProps {
  editor: Editor;
  projects: ProjectWorkspace;
  compact: boolean;
  children: ReactNode;
  colorOpen: boolean;
  onColor: () => void;
  catalog: StudioCatalog;
  artworks: readonly CatalogArtwork[];
  workspace: WorkspaceState;
  side: Side;
  onCategory: (id: string) => void;
  onSection: (section: LibrarySection | null) => void;
  onInspect: (id: string) => void;
  onInspectUpload: (id: string) => void;
  onInspectVector: (item: VectorInspection, updateDraft?: boolean) => void;
  onPlace: PlaceDraft;
}
const sections = ["artwork", "upload", "text", "shapes", "saved"] as const;
export function ToolIcon({ section }: { section: LibrarySection | "garment" }) {
  if (section === "garment") return <StudioIcon name="front" />;
  if (section === "artwork" || section === "text")
    return <Icon name={section === "artwork" ? "image" : "text"} />;
  return (
    <StudioIcon
      name={section === "upload" ? "upload" : section === "shapes" ? "shapes" : "bookmark"}
    />
  );
}
export function AssetLibrary({
  editor,
  projects,
  locale,
  copy,
  catalog,
  artworks,
  workspace,
  side,
  onCategory,
  onSection,
  onInspect,
  onInspectUpload,
  onInspectVector,
  onPlace,
  compact,
  children,
  colorOpen,
  onColor,
}: Props) {
  const entries = artworks.filter((artwork) => artwork.categoryId === workspace.categoryId);
  const [previews, setPreviews] = useState<PreviewImage[]>([]);
  const preview = previews[0];
  const enqueuePreview = (image: PreviewImage) =>
    setPreviews((queue) =>
      queue.some((item) => item.id === image.id) ? queue : [...queue, image],
    );
  const finishPreview = () => setPreviews((queue) => queue.slice(1));
  const previousProject = useRef(editor.controller);
  const toolScroll = useRef<HTMLDivElement>(null);
  const scrollPositions = useRef<Partial<Record<LibrarySection, number>>>({});
  useLayoutEffect(() => {
    const host = toolScroll.current;
    if (!host) return;
    if (previousProject.current !== editor.controller) {
      previousProject.current = editor.controller;
      scrollPositions.current = {};
      host.scrollTop = 0;
    }
    if (compact && workspace.panel === "library" && workspace.section && toolScroll.current)
      toolScroll.current.scrollTop = scrollPositions.current[workspace.section] ?? 0;
  }, [compact, workspace.panel, workspace.section, editor.controller]);
  const firstAvailable = catalog.categories.find((category) =>
    artworks.some((artwork) => artwork.categoryId === category.id),
  );
  const previewArtwork = (artwork: CatalogArtwork) =>
    enqueuePreview({
      id: artwork.id,
      name: artwork.name[locale],
      src: artwork.source.originalSrc,
      width: artwork.source.originalWidth ?? artwork.source.width,
      height: artwork.source.originalHeight ?? artwork.source.height,
    });
  const root = !compact && !workspace.section && !colorOpen;
  const variant = catalog.products
    .find((product) => product.id === editor.state.project.garment.productId)
    ?.variants.find((item) => item.id === editor.state.project.garment.variantId);
  const garment = editor.state.project.garment;
  const swatch = garment.color ? hoodieSwatch(garment.color, garment) : variant?.swatch;
  const colorName = garment.color
    ? garmentPartCopy[locale].colors[garment.color]
    : variant?.name[locale];
  return (
    <div className="ds-library" data-library-home={root}>
      {root && (
        <nav className="ds-library-nav" aria-label={copy.library.tools}>
          {[...sections, "garment" as const].map((section) => (
            <button
              key={section}
              id={`ds-tool-${section}`}
              className="ds-tool-trigger"
              type="button"
              onClick={() => (section === "garment" ? onColor() : onSection(section))}
            >
              <ToolIcon section={section} />
              <span className="ds-tool-label">
                {section === "garment" ? copy.properties.color : copy.library[section]}
              </span>
              {section === "garment" && swatch && (
                <i
                  className="ds-library-color"
                  title={colorName}
                  role="img"
                  aria-label={colorName}
                  style={{ backgroundColor: swatch }}
                />
              )}
              <StudioIcon name="chevron" className="ds-chevron" />
            </button>
          ))}
        </nav>
      )}
      {!compact && colorOpen && children}
      <div
        ref={toolScroll}
        className="ds-library-tools"
        aria-label={copy.library.tools}
        onScroll={(event) => {
          if (compact && workspace.panel === "library" && workspace.section)
            scrollPositions.current[workspace.section] = event.currentTarget.scrollTop;
        }}
      >
        {sections.map((section) => (
          <section
            className="ds-tool-section"
            key={section}
            data-expanded={workspace.section === section}
            hidden={!compact && workspace.section !== section}
          >
            <div
              id={`ds-tool-content-${section}`}
              className="ds-tool-content"
              role="region"
              aria-label={copy.library[section]}
              aria-hidden={workspace.section !== section}
              inert={workspace.section !== section}
            >
              <div className="ds-tool-reveal">
                <div className="ds-tool-inner">
                  {section === "artwork" ? (
                    <>
                      <ArtworkCategories
                        categories={catalog.categories}
                        current={workspace.categoryId}
                        onChange={onCategory}
                        locale={locale}
                        copy={copy}
                      />
                      <div
                        id="ds-library-results"
                        className="ds-library-content"
                        aria-live="polite"
                      >
                        {entries.length ? (
                          <div className="ds-artwork-grid">
                            {entries.map((artwork) => {
                              const name = artwork.name[locale];
                              const inspected = workspace.inspectedArtworkId === artwork.id;
                              const addLabel = `${copy.properties.add} · ${name} · ${copy.workspace[side]}`;
                              return (
                                <article
                                  key={artwork.id}
                                  className="ds-library-card ds-gallery-card"
                                  data-inspected={inspected}
                                >
                                  <button
                                    className="ds-artwork"
                                    type="button"
                                    aria-label={`${compact ? copy.imagePreview.open : copy.library.inspect}: ${name}`}
                                    title={`${compact ? copy.imagePreview.open : copy.library.inspect}: ${name}`}
                                    aria-pressed={compact ? undefined : inspected}
                                    aria-haspopup={compact ? "dialog" : undefined}
                                    onClick={() =>
                                      compact ? previewArtwork(artwork) : onInspect(artwork.id)
                                    }
                                  >
                                    <span className="ds-artwork-image">
                                      <Image
                                        draggable={false}
                                        src={artwork.thumbnail.src}
                                        width={artwork.thumbnail.width}
                                        height={artwork.thumbnail.height}
                                        alt=""
                                        sizes="(max-width: 600px) 42vw, 160px"
                                      />
                                      {inspected && (
                                        <span className="ds-library-inspected">
                                          <StudioIcon name="eye" />
                                        </span>
                                      )}
                                    </span>
                                    <span className="ds-library-artwork-name">{name}</span>
                                  </button>
                                  <button
                                    className="ds-library-preview"
                                    type="button"
                                    aria-label={`${copy.imagePreview.open} · ${name}`}
                                    aria-haspopup="dialog"
                                    onClick={() => previewArtwork(artwork)}
                                    title={copy.imagePreview.open}
                                  >
                                    <StudioIcon name="previewImage" />
                                  </button>
                                  <AddButton
                                    compact
                                    className="ds-library-add"

                                    onClick={(event) =>
                                      onPlace({ kind: "artwork", id: artwork.id }, side, event)
                                    }
                                    title={addLabel}
                                    aria-label={addLabel}
                                    aria-describedby="ds-library-rights"
                                  >
                                    <span>{copy.library.addShort}</span>
                                  </AddButton>
                                </article>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="ds-empty ds-library-empty">
                            <Icon name="image" />
                            <h3>{copy.library.empty}</h3>
                            <p>{copy.library.emptyHint}</p>
                            {firstAvailable && (
                              <button
                                className="ds-text-button"
                                type="button"
                                onClick={() => {
                                  onCategory(firstAvailable.id);
                                  focusCategory(firstAvailable.id);
                                }}
                              >
                                {copy.library.back}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                      <p id="ds-library-rights" className="ds-library-note">
                        {copy.library.referenceNote}
                      </p>
                    </>
                  ) : section === "upload" ? (
                    <UploadLibrary
                      editor={editor}
                      copy={copy}
                      locale={locale}
                      compact={compact}
                      onPlace={onPlace}
                      onInspect={onInspectUpload}
                      onPreview={enqueuePreview}
                    />
                  ) : section === "text" ? (
                    <TextLibrary
                      copy={copy}
                      locale={locale}
                      editor={editor}
                      active={
                        workspace.section === section && (!compact || workspace.panel === "library")
                      }
                      onPlace={onPlace}
                    />
                  ) : section === "shapes" ? (
                    <VectorLibrary
                      editor={editor}
                      copy={copy}
                      locale={locale}
                      active={
                        workspace.section === "shapes" &&
                        (!compact || workspace.panel === "library")
                      }
                      compact={compact}
                      onPlace={onPlace}
                      onInspectVector={onInspectVector}
                    />
                  ) : (
                    workspace.section === "saved" && (
                      <ProjectLibrary actions={projects} locale={locale} />
                    )
                  )}
                </div>
              </div>
            </div>
          </section>
        ))}
      </div>
      {preview && (
        <ImagePreview
          key={preview.id}
          image={preview}
          caption={
            preview.file
              ? undefined
              : catalog.categories.find(({ id }) => id === workspace.categoryId)?.name[locale]
          }
          side={side}
          locale={locale}
          copy={copy}
          onClose={finishPreview}
          editor={editor}
          onAdd={(target, garmentPart, edit) =>
            onPlace(
              preview.file
                ? { kind: "upload", id: preview.id, garmentPart, edit }
                : { kind: "artwork", id: preview.id, garmentPart, edit },
              target,
            )
          }
        />
      )}
    </div>
  );
}
