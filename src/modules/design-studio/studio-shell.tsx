"use client";

import Image from "next/image";
import Link from "next/link";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
  type TransitionEvent,
} from "react";
import { initializeLogoMotion } from "@/modules/landing/motion/logo-motion";
import { usePanelPreferences } from "./use-panel-preferences";
import { useDesktopLayout } from "./use-desktop-layout";
import type { DockSide, DesktopPanel } from "./desktop-layout";
import { DesktopStack } from "./components/desktop-stack";
import { ArrangeWorkspace } from "./components/arrange-workspace";
import { panelWidths, sheetSizes } from "./panel-layout";
import { PanelResizeHandle } from "./components/panel-resize-handle";
import { initialCamera, type Camera } from "./camera";
import { useWorkspaceTheme } from "./use-workspace-theme";
import { Icon } from "@/components/icon";
import { useStudioLanguage, type StudioDictionaries } from "./components/studio-language";
import { assets } from "@/modules/landing/assets";
import { direction } from "@/i18n/config";
import { availableVariants, compatibleArtworks } from "./catalog/selectors";
import { initialWorkspace } from "./state";
import { useEditor } from "./editor/use-editor";
import { notifyStudio, resolveStudioNotice } from "./components/studio-toast";
import { insertDraft, placementFailure, type PlaceDraft } from "./components/placement-draft";
import { vectorName } from "./editor/vector-catalog";
import type { Transform } from "./editor/document";
import { AssetLibrary } from "./components/asset-library";
import { Inspector } from "./components/inspector";
import { usePresentedVariant } from "./components/garment-presentation";
import type { LibraryInspection } from "./components/placement-inspector";
import { Workspace } from "./components/workspace";
import { ReviewScreen } from "./review/review-screen";
import { useReviewStep } from "./review/use-review-step";
import { WorkflowBar } from "./components/workflow-bar";
import { StudioIcon } from "./components/studio-icon";
import { ResponsivePanel, MobileTools, useCompactLayout } from "./components/responsive-panel";
import { MobileTabMenu, type MobileTab } from "./components/mobile-panel-tabs";
import { SaveStatus } from "./components/save-status";
import { useProjectWorkspace } from "./projects/use-project-workspace";
import { ProjectDialog } from "./projects/project-dialog";
import { ProjectFeedback } from "./projects/project-feedback";
import { AppearanceControl } from "./components/appearance-control";
import { workspaceAssets } from "./catalog/assets";
import type { GarmentProduct, Panel, StudioCatalog, WorkspaceState, WorkspaceTheme } from "./types";

export function StudioShell({
  catalog,
  product,
  dictionaries,
  initialTheme,
}: {
  dictionaries: StudioDictionaries;
  catalog: StudioCatalog;
  product: GarmentProduct;
  initialTheme: WorkspaceTheme;
}) {
  const { locale, copy, toggle } = useStudioLanguage(dictionaries);
  const compact = useCompactLayout();
  const { reviewing, review, edit } = useReviewStep();
  const [gridHost, setGridHost] = useState<HTMLDivElement | null>(null);
  const [liveColumn, setLiveColumn] = useState<{ side: DockSide; width: number } | null>(null);
  const [arranging, setArranging] = useState(false);
  const [arrangePresent, setArrangePresent] = useState(false);
  if (compact && arranging) setArranging(false);
  if (compact && arrangePresent) setArrangePresent(false);
  const [placementAnnouncement, announcePlacement] = useState("");
  const [focus, setFocus] = useState(false);
  const { savedSize, fullscreen, pinned, toggleFullscreen, togglePin } = usePanelPreferences();
  const main = useRef<HTMLElement>(null);
  const [mainSize, setMainSize] = useState({
    width: 1200,
    height: 600,
    viewportHeight: 900,
    viewportWidth: 1440,
  });
  const defaultColumnWidth = Math.max(
    260,
    Math.min(320, Math.round(mainSize.viewportWidth * 0.26)),
  );
  const [desktop, setDesktop] = useDesktopLayout(defaultColumnWidth);
  const [resizing, setResizing] = useState(false);
  const [sheetResizing, setSheetResizing] = useState(false);
  const sheetRelease = useRef(0);
  if (!compact && sheetResizing) setSheetResizing(false);
  function trackSheetResize(event: TransitionEvent<HTMLElement>) {
    if (
      event.target !== event.currentTarget ||
      event.nativeEvent.propertyName !== "grid-template-rows"
    )
      return;
    cancelAnimationFrame(sheetRelease.current);
    if (event.type === "transitionrun") {
      setSheetResizing(true);
    } else {
      // Let the viewport and garment ResizeObservers commit the final fit before
      // restoring raster density. A reversed transition cancels this release.
      sheetRelease.current = requestAnimationFrame(() => {
        sheetRelease.current = requestAnimationFrame(() => setSheetResizing(false));
      });
    }
  }
  useEffect(() => () => cancelAnimationFrame(sheetRelease.current), []);
  useEffect(() => {
    const viewport = window.visualViewport;
    const shell = main.current?.parentElement;
    if (!compact || !viewport || !shell) return;
    // Some mobile keyboards shrink only the visual viewport. Keep the sheet
    // and its input actions visible without overriding browser pinch zoom.
    const measure = () => {
      if (viewport.scale === 1 && innerHeight - viewport.height > 100) {
        shell.style.setProperty("--ds-keyboard-height", `${viewport.height}px`);
        shell.style.setProperty("--ds-keyboard-top", `${viewport.offsetTop}px`);
      } else {
        shell.style.removeProperty("--ds-keyboard-height");
        shell.style.removeProperty("--ds-keyboard-top");
      }
    };
    measure();
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
      shell.style.removeProperty("--ds-keyboard-height");
      shell.style.removeProperty("--ds-keyboard-top");
    };
  }, [compact]);
  useEffect(() => {
    const element = main.current!;
    const observer = new ResizeObserver(([entry]) => {
      if (entry)
        setMainSize({
          width:
            entry.contentRect.width - 2 * (parseFloat(getComputedStyle(element).columnGap) || 0),
          height: entry.contentRect.height,
          viewportHeight: innerHeight,
          viewportWidth: innerWidth,
        });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const visible = {
    left: desktop.columns.left.filter((id) => !desktop.hidden.includes(id)),
    right: desktop.columns.right.filter((id) => !desktop.hidden.includes(id)),
  };
  const collapsed = {
    library: desktop.collapsed.left || !visible.left.length,
    inspector: desktop.collapsed.right || !visible.right.length,
  };
  const widths = panelWidths(
    mainSize.width,
    {
      library: liveColumn?.side === "left" ? liveColumn.width : desktop.widths.left,
      inspector: liveColumn?.side === "right" ? liveColumn.width : desktop.widths.right,
    },
    collapsed,
  );
  const [camera, setCamera] = useState<Camera>(initialCamera);
  const previousCamera = useRef(initialCamera);
  const revealPlacement = useRef<((transform: Transform, ensureVisible?: boolean) => void) | null>(
    null,
  );
  const pendingPlacement = useRef<{ id: string; transform: Transform } | null>(null);
  const lastTrigger = useRef<{ button: HTMLButtonElement; at: number } | null>(null);
  const studioRoot = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useWorkspaceTheme(initialTheme, studioRoot);
  useEffect(() => initializeLogoMotion(), []);
  const variants = availableVariants(product);
  const editor = useEditor(catalog, product.id, variants[0]!.id);
  const project = editor.state.project;
  const selectedIds = editor.state.selection[editor.state.activeSide].join(",");
  const [workspaceState, setWorkspace] = useState<WorkspaceState>(() => ({
    ...initialWorkspace(catalog.categories[0]?.id ?? ""),
    inspectorTab: selectedIds ? ("element" as const) : ("garment" as const),
  }));
  const workspace = { ...workspaceState, view: editor.state.view };
  // Short portrait screens need enough garment height to keep its action rail narrow.
  const shortPortrait =
    mainSize.viewportHeight <= 680 && mainSize.viewportWidth < mainSize.viewportHeight;
  const panelSize = savedSize ?? (shortPortrait ? "medium" : "expanded");
  const panelFullscreen = compact && !focus && workspace.panel !== null && fullscreen;
  const mobileTab: MobileTab =
    workspace.panel === "inspector"
      ? workspace.inspectorTab === "layers"
        ? "layers"
        : "properties"
      : (workspace.section ?? "artwork");
  const expanded = panelSize === "expanded";
  const snaps = sheetSizes(mainSize.viewportHeight, mainSize.height);
  const [extraInspection, setExtraInspection] = useState<LibraryInspection | null>(null);
  const [previousSelection, setPreviousSelection] = useState(selectedIds);
  if (selectedIds !== previousSelection) {
    setPreviousSelection(selectedIds);
    if (selectedIds) {
      // A placed selection takes ownership of Properties. Later deselection
      // should reveal the hoodie, not resurrect that object's placement form.
      if (compact) setExtraInspection(null);
      setWorkspace((current) => ({
        ...current,
        inspectedArtworkId: compact ? null : current.inspectedArtworkId,
        inspectorTab:
          compact && current.panel === "inspector" && current.inspectorTab === "layers"
            ? "layers"
            : "element",
      }));
    }
  }
  const restorePanelFocus = useRef<string | null>(null);
  useEffect(() => {
    if (workspace.panel === null && restorePanelFocus.current) {
      document.getElementById(restorePanelFocus.current)?.focus({ preventScroll: true });
      restorePanelFocus.current = null;
    }
  }, [workspace.panel]);
  useEffect(() => {
    const pending = pendingPlacement.current;
    if (!pending || workspace.panel !== null || !compact) return;
    let cancelled = false;
    const frame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));
    async function reveal() {
      // The grid track animates the actual viewport. Read the fitted garment after its ResizeObserver.
      await frame();
      await Promise.allSettled(
        (main.current?.getAnimations() ?? []).map((animation) => animation.finished),
      );
      await frame();
      await frame();
      if (cancelled || pendingPlacement.current !== pending || !pending) return;
      pendingPlacement.current = null;
      if (selectedIds === pending.id) revealPlacement.current?.(pending.transform, true);
    }
    void reveal();
    return () => {
      cancelled = true;
    };
  }, [compact, workspace.panel, selectedIds]);
  const catalogVariant = variants.find((item) => item.id === project.garment.variantId)!;
  const variant = usePresentedVariant(catalogVariant, project, locale);
  const artworks = compatibleArtworks(catalog.artworks, product.id, variant.id);
  const selectedObject =
    project.sides[editor.state.activeSide].objectsById[
      editor.state.selection[editor.state.activeSide][0] ?? ""
    ];
  const artwork = artworks.find(
    (item) =>
      item.id ===
      (workspace.inspectedArtworkId ??
        (selectedObject?.kind === "artwork" ? selectedObject.artwork.id : null)),
  );
  const update = (patch: Partial<WorkspaceState>) =>
    setWorkspace((current) => ({ ...current, ...patch }));
  const openPanel = (panel: Exclude<Panel, null>) => {
    if (compact) {
      restorePanelFocus.current = `ds-toggle-${panel}`;
      update({ panel });
    } else {
      const id = panel === "library" ? "library" : "properties";
      setDesktop((current) => {
        const side = current.columns.left.includes(id) ? "left" : "right";
        if (!current.collapsed[side] && !current.hidden.includes(id)) return current;
        return {
          ...current,
          collapsed: { ...current.collapsed, [side]: false },
          hidden: current.hidden.filter((p) => p !== id),
        };
      });
    }
  };
  const selectMobileTab = (tab: MobileTab) => {
    if (tab === "properties" || tab === "layers") {
      restorePanelFocus.current = "ds-toggle-inspector";
      update({
        panel: "inspector",
        inspectorTab:
          tab === "layers"
            ? "layers"
            : selectedObject || artwork || extraInspection
              ? "element"
              : "garment",
      });
    } else {
      restorePanelFocus.current = "ds-toggle-library";
      update({ panel: "library", section: tab });
    }
  };
  const closePanel = () => update({ panel: null });
  const projects = useProjectWorkspace(
    editor,
    locale,
    workspace.section === "saved" && (!compact || workspace.panel === "library"),
    () => {
      setCamera(initialCamera);
      pendingPlacement.current = null;
      lastTrigger.current = null;
      announcePlacement("");
      setExtraInspection(null);
      update({
        inspectedArtworkId: null,
        inspectorTab: "garment",
        ...(compact && !pinned && { panel: null }),
      });
    },
  );
  useEffect(() => () => editor.controller.cancelTextEdit(), [editor.controller]);
  const toggleFocus = () => {
    editor.controller.cancelTextEdit();
    if (!focus) previousCamera.current = camera;
    setCamera(focus ? previousCamera.current : initialCamera);
    setFocus(!focus);
  };
  const exitFocus = useEffectEvent(() => {
    setCamera(previousCamera.current);
    setFocus(false);
  });
  useEffect(() => {
    if (!focus) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.getElementById("ds-fullscreen")?.focus({ preventScroll: true });
    const escape = (event: KeyboardEvent) => {
      if (
        editor.controller.getSnapshot().editingText ||
        event.isComposing ||
        (event.target instanceof Element &&
          event.target.closest("[data-text-editing],dialog[open]"))
      )
        return;
      if (event.key === "Tab") {
        const controls = [
          ...document.querySelectorAll<HTMLButtonElement>(
            ".ds-editing-rail button:not(:disabled), .ds-canvas-controls button:not(:disabled), .ds-context-toolbar button:not(:disabled), .ds-canvas-bottom button:not(:disabled)",
          ),
        ].filter((button) => button.getClientRects().length);
        const target = event.shiftKey ? controls.at(-1) : controls[0];
        const boundary = event.shiftKey ? controls[0] : controls.at(-1);
        if (document.activeElement === boundary) {
          event.preventDefault();
          target?.focus();
        }
        return;
      }
      if (event.key !== "Escape") return;
      if (document.querySelector('[popover="auto"]:popover-open')) return;
      if (editor.controller.getGesture()) {
        editor.controller.cancel();
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      exitFocus();
    };
    document.addEventListener("keydown", escape, true);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", escape, true);
      document.getElementById("ds-fullscreen")?.focus({ preventScroll: true });
    };
  }, [focus, editor.controller]);
  function inspectLibraryItem(item: LibraryInspection, showProperties: boolean) {
    if (editor.state.selection[editor.state.activeSide].length)
      editor.controller.select(editor.state.activeSide, []);
    setExtraInspection(item);
    update({ inspectedArtworkId: null, inspectorTab: "element" });
    if (showProperties) openPanel("inspector");
  }
  const placeDraft: PlaceDraft = (draft, side, activation) => {
    const trigger = activation?.currentTarget;
    const now = activation?.timeStamp ?? 0;
    if (
      compact &&
      trigger &&
      lastTrigger.current?.button === trigger &&
      now - lastTrigger.current.at < 450
    )
      return null;
    const { controller } = editor;
    try {
      const object = insertDraft(controller, draft, side);
      if (editor.state.view !== "both" && editor.state.view !== side) controller.setView(side);
      if (trigger) lastTrigger.current = { button: trigger, at: now };
      if (compact && !pinned)
        pendingPlacement.current = { id: object.id, transform: object.transform };
      else if (compact || draft.kind !== "artwork") revealPlacement.current?.(object.transform);
      setExtraInspection(null);
      update({
        inspectedArtworkId: !compact && draft.kind === "artwork" ? draft.id : null,
        inspectorTab: "element",
        ...(compact && !pinned && { panel: null }),
      });
      const name =
        object.kind === "shape" || object.kind === "sticker"
          ? vectorName(object, locale)
          : draft.kind === "artwork"
            ? (artworks.find((asset) => asset.id === draft.id)?.name[locale] ?? object.name)
            : object.name;
      announcePlacement([copy.library.added, name, copy.workspace[side]].join(" · "));
      resolveStudioNotice("placement-result");
      return null;
    } catch (error) {
      const reason = placementFailure(draft, error, copy);
      notifyStudio({ key: "placement-result", tone: "error", text: reason });
      return reason;
    }
  };
  const library = (
    <AssetLibrary
      projects={projects}
      editor={editor}
      compact={compact}
      locale={locale}
      copy={copy}
      catalog={catalog}
      artworks={artworks}
      workspace={workspace}
      side={editor.state.activeSide}
      onCategory={(categoryId) => update({ categoryId, section: "artwork" })}
      onSection={(section) => update({ section })}
      onInspect={(inspectedArtworkId) => {
        setExtraInspection(null);
        if (editor.state.selection[editor.state.activeSide].length)
          editor.controller.select(editor.state.activeSide, []);
        update({ inspectedArtworkId, inspectorTab: "element" });
        openPanel("inspector");
      }}
      onInspectUpload={(id) => inspectLibraryItem({ kind: "upload", id }, true)}
      onInspectVector={(item, updateDraft) => {
        if (!updateDraft) return inspectLibraryItem(item, !compact);
        setExtraInspection((current) => {
          if (current?.kind === "shape" && item.kind === "shape" && current.type === item.type)
            return item;
          if (current?.kind === "sticker" && item.kind === "sticker" && current.id === item.id)
            return item;
          return current;
        });
      }}
      onPlace={placeDraft}
    />
  );
  const inspector = (section?: "properties" | "layers") => (
    <Inspector
      onPlace={placeDraft}
      editor={editor}
      compact={compact}
      section={section}
      locale={locale}
      copy={copy}
      product={product}
      variants={variants}
      variant={variant}
      artwork={artwork}
      category={
        catalog.categories.find((category) => category.id === artwork?.categoryId)?.name[locale]
      }
      extraInspection={extraInspection}
      tab={
        compact &&
        workspace.inspectorTab !== "layers" &&
        !selectedObject &&
        !artwork &&
        !extraInspection
          ? "garment"
          : workspace.inspectorTab
      }
      onTab={(inspectorTab) => update({ inspectorTab })}
      onVariant={(variantId) => {
        if (
          variantId !== project.garment.variantId &&
          variants.some((item) => item.id === variantId)
        ) {
          // Variant changes need reviewed registration/compatibility migration before enabling.
          update({ inspectedArtworkId: null });
        }
      }}
    />
  );
  const column = (side: DockSide) => {
    const left = side === "left";
    const host = left ? "library" : "inspector";
    const ids = visible[side];
    const names: Record<DesktopPanel, string> = {
      library: copy.library.title,
      properties: copy.arrangement.properties,
      layers: copy.layers.title,
    };
    const defaultInspector = ids.join() === "properties,layers";
    const title = defaultInspector
      ? copy.properties.title
      : ids.length
        ? ids.map((id) => names[id]).join(" · ")
        : copy.arrangement[side];
    const resizeTitle =
      ids.join() === "library" && left
        ? copy.resizeLibrary
        : defaultInspector && !left
          ? copy.resizeInspector
          : left
            ? copy.arrangement.resizeLeft
            : copy.arrangement.resizeRight;
    return (
      <ResponsivePanel
        id={host}
        dockLabel={copy.arrangement[side]}
        empty={!ids.length}
        leading={
          ids[0] === "library" ? (
            <Icon name="image" />
          ) : ids[0] === "properties" ? (
            <Icon name="adjustments" />
          ) : (
            <StudioIcon name={ids.length ? "layers" : left ? "dockLeft" : "dockRight"} />
          )
        }
        locale={locale}
        title={title}
        collapseLabel={copy.collapsePanel}
        collapsed={collapsed[host]}
        onToggle={() => {
          setDesktop((cur) => ({
            ...cur,
            collapsed: { ...cur.collapsed, [side]: !cur.collapsed[side] },
          }));
        }}
        resize={
          !collapsed[host] && (
            <PanelResizeHandle
              side={host}
              label={resizeTitle}
              width={widths[host]}
              maximum={left ? widths.libraryMaximum : widths.inspectorMaximum}
              onPreview={(width) => setLiveColumn(width === null ? null : { side, width })}
              onResize={(width) =>
                setDesktop((cur) => ({ ...cur, widths: { ...cur.widths, [side]: width } }))
              }
              onDragging={setResizing}
            />
          )
        }
      >
        <DesktopStack
          ids={ids}
          layout={desktop}
          sections={{ library, properties: inspector("properties"), layers: inspector("layers") }}
          label={(above, below) =>
            defaultInspector
              ? copy.resizeSplit
              : `${copy.arrangement.separator} · ${names[above]} / ${names[below]}`
          }
          onWeights={(weights) =>
            setDesktop((cur) => ({ ...cur, weights: { ...cur.weights, ...weights } }))
          }
        />
      </ResponsivePanel>
    );
  };
  return (
    <div
      className="ds-page"
      ref={studioRoot}
      data-review={reviewing}
      data-document-revision={project.revision}
      data-undo-count={editor.state.undoCount}
      data-redo-count={editor.state.redoCount}
      data-focus={focus}
      data-resizing={resizing}
      data-panel-dock="bottom"
      data-library-collapsed={collapsed.library}
      data-inspector-collapsed={collapsed.inspector}
      data-panel-expanded={expanded}
      data-locale={locale}
      data-theme={theme}
      data-panel-open={workspace.panel !== null}
    >
      {(["dark", "light"] as const).map((theme) => (
        <Image
          key={theme}
          src={workspaceAssets[theme].src}
          width={workspaceAssets[theme].width}
          height={workspaceAssets[theme].height}
          alt=""
          className={`ds-environment ds-environment-${theme}`}
          sizes="100vw"
          loading="eager"
          unoptimized
          aria-hidden="true"
        />
      ))}
      <header className="ds-header" inert={!reviewing && panelFullscreen}>
        <div className="ds-header-start">
          <div className="ds-brand">
            <Link className="brand-logo" href={`/${locale}`} aria-label={copy.home}>
              <Image
                {...assets.logo[theme === "dark" ? "light" : "navy"]}
                alt="ONYX"
                sizes="88px"
                loading="eager"
              />
            </Link>
            <div className="ds-title-status">
              <h1>{copy.title}</h1>
              <SaveStatus copy={copy} state={projects.status} />
            </div>
          </div>
        </div>
        <div className="ds-header-workspace">
          <Link
            className="ds-home-link"
            href={`/${locale}`}
            aria-label={copy.backHome}
            title={copy.backHome}
          >
            <Icon name="home" />
            <span>{copy.backHome}</span>
          </Link>
          {!compact && !reviewing && (
            <button
              id="ds-arrange-workspace"
              type="button"
              className="ds-arrange-trigger"
              aria-expanded={arranging}
              aria-haspopup="dialog"
              aria-controls={arrangePresent ? "ds-arrange-dialog" : undefined}
              aria-label={copy.arrangement.title}
              onClick={() => {
                setArrangePresent(true);
                setArranging(!arranging);
              }}
            >
              <StudioIcon name="panel" />
              <span>{copy.arrangement.title}</span>
            </button>
          )}
        </div>
        <div className="ds-header-utilities">
          <AppearanceControl copy={copy} theme={theme} onTheme={setTheme} />
          {toggle}
        </div>
      </header>
      {compact && !focus && (
        <nav
          className="ds-upper-panels"
          aria-label={copy.panels}
          inert={panelFullscreen || reviewing}
        >
          {(["library", "inspector"] as const).map((id) => (
            <MobileTabMenu
              key={id}
              group={id}
              copy={copy}
              selected={workspace.panel === id ? mobileTab : null}
              onSelect={selectMobileTab}
            />
          ))}
        </nav>
      )}
      <main
        ref={main}
        id={reviewing ? "ds-design" : "main-content"}
        inert={reviewing}
        className="ds-layout"
        tabIndex={-1}
        onTransitionRun={compact ? trackSheetResize : undefined}
        onTransitionCancel={compact ? trackSheetResize : undefined}
        onTransitionEnd={compact ? trackSheetResize : undefined}
        style={
          {
            "--ds-left-width": `${widths.library}px`,
            "--ds-right-width": `${widths.inspector}px`,
            "--ds-sheet-height": `${snaps[panelSize]}px`,
          } as CSSProperties
        }
      >
        <div className="ds-grid-plane" ref={setGridHost} aria-hidden="true" />
        {!compact && column("left")}
        <div
          className="ds-center"
          inert={panelFullscreen}
          dir={direction(locale)}
          role={focus ? "dialog" : undefined}
          aria-modal={focus ? true : undefined}
          aria-label={focus ? copy.fullscreen : undefined}
        >
          <Workspace
            onCanvasTap={
              compact && workspace.panel && !focus && !pinned && !fullscreen
                ? () => {
                    restorePanelFocus.current = null;
                    closePanel();
                  }
                : undefined
            }
            gridHost={gridHost}
            editor={editor}
            resizingColumns={resizing || (compact && sheetResizing)}
            compact={compact}
            focus={focus}
            onFocus={toggleFocus}
            locale={locale}
            copy={copy}
            variant={variant}
            workspace={workspace}
            theme={theme}
            onView={(view) => editor.controller.setView(view)}
            camera={camera}
            onCamera={setCamera}
            revealPlacement={revealPlacement}
          />
        </div>
        {!compact && column("right")}
        {compact && (
          <MobileTools
            locale={locale}
            copy={copy}
            panel={workspace.panel}
            suspended={focus || reviewing}
            tab={mobileTab}
            onTab={selectMobileTab}
            pinned={pinned}
            fullscreen={fullscreen}
            onPin={togglePin}
            onFullscreen={toggleFullscreen}
            onClose={closePanel}
            library={library}
            inspector={inspector()}
          />
        )}
      </main>
      {!compact && arrangePresent && (
        <ArrangeWorkspace
          view={workspace.view}
          columnWidths={[
            widths.library,
            mainSize.width - widths.library - widths.inspector,
            widths.inspector,
          ]}
          onView={(view) => editor.controller.setView(view)}
          onFit={() => setCamera(initialCamera)}
          open={arranging}
          onClosed={() => setArrangePresent(false)}
          layout={desktop}
          onChange={setDesktop}
          locale={locale}
          copy={copy}
          onClose={() => setArranging(false)}
        />
      )}
      {(!compact || workspace.panel === null) && (
        <WorkflowBar
          onReview={() => {
            if (editor.controller.getGesture() || projects.busy) return;
            if (projects.notice && !projects.noticeIssue) projects.dismiss();
            review();
          }}
          reviewing={reviewing}
          locale={locale}
          copy={copy}
          product={product}
          variant={variant}
          save={{ state: projects.status, onSave: () => projects.save() }}
        />
      )}
      {reviewing && (
        <ReviewScreen
          locale={locale}
          copy={copy}
          editor={editor}
          product={product}
          projects={projects}
          onEdit={(side, id) => {
            if (side) {
              editor.controller.setView(side);
              if (id) editor.controller.select(side, [id]);
            }
            edit();
          }}
        />
      )}
      {projects.prompt && (
        <ProjectDialog
          key={projects.prompt.key}
          question={projects.prompt.question}
          answer={projects.prompt.answer}
          copy={projects.copy}
        />
      )}
      <span className="ds-accessible-help" role="status" aria-atomic="true">
        {placementAnnouncement}
      </span>
      <ProjectFeedback
        compact={compact}
        projects={projects}
        onOpen={() => {
          if (reviewing) edit();
          if (compact) selectMobileTab("saved");
          else {
            openPanel("library");
            update({ section: "saved" });
          }
        }}
      />
    </div>
  );
}
