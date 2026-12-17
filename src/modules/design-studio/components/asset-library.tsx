import Image from "next/image";
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "@/components/icon";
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
function ToolIcon({ section }: { section: LibrarySection }) {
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
      if (!compact && host.contains(document.activeElement))
        host
          .querySelector<HTMLElement>(".ds-tool-trigger[aria-expanded=true]")
          ?.focus({ preventScroll: true });
    }
    if (compact && workspace.panel === "library" && workspace.section && toolScroll.current)
      toolScroll.current.scrollTop = scrollPositions.current[workspace.section] ?? 0;
  }, [compact, workspace.panel, workspace.section, editor.controller]);
  useLayoutEffect(() => {
    const host = toolScroll.current;
    if (compact || !host || !workspace.section) return;
    const trigger = host.querySelector<HTMLElement>(".ds-tool-trigger[aria-expanded=true]");
    if (!trigger || trigger !== document.activeElement) return;
    // The previous accordion may still be collapsing above this trigger.
    const follow = () => {
      if (document.activeElement !== trigger) return;
      const y = trigger.offsetTop;
      if (y < host.scrollTop || y + trigger.offsetHeight + 84 > host.scrollTop + host.clientHeight)
        host.scrollTop = Math.max(0, y - 3);
    };
    follow();
    const observer = new ResizeObserver(follow);
    host.querySelectorAll(".ds-tool-content").forEach((panel) => observer.observe(panel));
    const stop = () => observer.disconnect();
    host.addEventListener("wheel", stop, { passive: true });
    host.addEventListener("touchstart", stop, { passive: true });
    return () => {
      stop();
      host.removeEventListener("wheel", stop);
      host.removeEventListener("touchstart", stop);
    };
  }, [compact, workspace.section]);
  const firstAvailable = catalog.categories.find((category) =>
    artworks.some((artwork) => artwork.categoryId === category.id),
  );
  const focusCategory = (id: string) => {
    onCategory(id);
    document.getElementById(`ds-category-${id}`)?.focus();
  };
  const navigateCategories = (event: KeyboardEvent<HTMLDivElement>) => {
    const count = catalog.categories.length;
    const current = catalog.categories.findIndex(
      (category) => category.id === workspace.categoryId,
    );
    if (current < 0) return;
    const forward = locale === "ar" ? "ArrowLeft" : "ArrowRight";
    const backward = locale === "ar" ? "ArrowRight" : "ArrowLeft";
    const next = {
      [forward]: (current + 1) % count,
      [backward]: (current + count - 1) % count,
      ArrowDown: (current + 1) % count,
      ArrowUp: (current + count - 1) % count,
      Home: 0,
      End: count - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    focusCategory(catalog.categories[next]!.id);
  };
  const previewArtwork = (artwork: CatalogArtwork) =>
    enqueuePreview({
      id: artwork.id,
      name: artwork.name[locale],
      src: artwork.source.originalSrc,
      width: artwork.source.originalWidth ?? artwork.source.width,
      height: artwork.source.originalHeight ?? artwork.source.height,
    });
  const trigger = (section: LibrarySection) => (
    <button
      id={`ds-tool-${section}`}
      className="ds-tool-trigger"
      type="button"
      aria-expanded={workspace.section === section}
      aria-controls={`ds-tool-content-${section}`}
      aria-label={copy.library[section]}
      title={copy.library[section]}
      onClick={() => onSection(workspace.section === section ? null : section)}
    >
      <ToolIcon section={section} />
      <span className="ds-tool-label">{copy.library[section]}</span>
      <span className="ds-tool-short" aria-hidden="true">
        {copy.tools[section]}
      </span>
      <StudioIcon name="chevron" className="ds-chevron" />
    </button>
  );
  return (
    <div className="ds-library ds-surface">
      <h2>{copy.library.title}</h2>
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
          >
            {!compact && <h3>{trigger(section)}</h3>}
            <div
              id={`ds-tool-content-${section}`}
              className="ds-tool-content"
              role="region"
              aria-labelledby={compact ? undefined : `ds-tool-${section}`}
              aria-label={compact ? copy.tools[section] : undefined}
              aria-hidden={workspace.section !== section}
              inert={workspace.section !== section}
            >
              <div className="ds-tool-reveal">
                <div className="ds-tool-inner">
                  {section === "artwork" ? (
                    <>
                      <div
                        className="ds-category-tabs"
                        role="group"
                        aria-label={copy.library.categories}
                        onKeyDown={navigateCategories}
                      >
                        {catalog.categories.map((category) => (
                          <button
                            key={category.id}
                            id={`ds-category-${category.id}`}
                            type="button"
                            aria-controls="ds-library-results"
                            tabIndex={workspace.categoryId === category.id ? 0 : -1}
                            aria-pressed={workspace.categoryId === category.id}
                            onClick={() => onCategory(category.id)}
                          >
                            {category.id === "abstract" ? (
                              <StudioIcon name="shapes" />
                            ) : (
                              <Icon name={category.id === "typography" ? "text" : "grid"} />
                            )}
                            {category.name[locale]}
                          </button>
                        ))}
                      </div>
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
                                  className="ds-library-card"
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
                                  >
                                    <StudioIcon name="previewImage" />
                                  </button>
                                  <button
                                    className="ds-library-add"
                                    type="button"
                                    onClick={(event) =>
                                      onPlace({ kind: "artwork", id: artwork.id }, side, event)
                                    }
                                    title={addLabel}
                                    aria-label={addLabel}
                                    aria-describedby="ds-library-rights"
                                  >
                                    <StudioIcon name="plus" />
                                    <span>{copy.library.addShort}</span>
                                  </button>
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
                                onClick={() => focusCategory(firstAvailable.id)}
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
