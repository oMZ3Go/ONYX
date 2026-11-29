"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState, type CSSProperties } from "react";
import { initializeLogoMotion } from "@/modules/landing/motion/logo-motion";
import { usePanelPreferences } from "./use-panel-preferences";
import { useDesktopLayout } from "./use-desktop-layout";
import type { DockSide, DesktopPanel } from "./desktop-layout";
import { DesktopStack } from "./components/desktop-stack";
import { ArrangeWorkspace } from "./components/arrange-workspace";
import {
  mobileDock,
  mobilePanelWidth,
  panelWidths,
  sheetSizes,
  sideSheetSizes,
  type PanelPreferences,
} from "./panel-layout";
import { PanelResizeHandle } from "./components/panel-resize-handle";
import { initialCamera, type Camera } from "./camera";
import { useWorkspaceTheme } from "./use-workspace-theme";
import { Icon } from "@/components/icon";
import { LanguageSwitcher } from "@/components/language-switcher";
import { assets } from "@/modules/landing/assets";
import { direction } from "@/i18n/config";
import { availableVariants, compatibleArtworks } from "./catalog/selectors";
import { initialWorkspace } from "./state";
import { useEditor } from "./editor/use-editor";
import type { Transform } from "./editor/document";
import { AssetLibrary } from "./components/asset-library";
import { Inspector } from "./components/inspector";
import type { LibraryInspection } from "./components/placement-inspector";
import { Workspace } from "./components/workspace";
import { WorkflowBar } from "./components/workflow-bar";
import { StudioIcon } from "./components/studio-icon";
import { ResponsivePanel, MobileTools, useCompactLayout } from "./components/responsive-panel";
import { SaveStatus } from "./components/save-status";
import { AppearanceControl } from "./components/appearance-control";
import { workspaceAssets } from "./catalog/assets";
import type {
  GarmentProduct,
  LocalizedStudioProps,
  Panel,
  StudioCatalog,
  WorkspaceState,
  WorkspaceTheme,
} from "./types";

export function StudioShell({
  catalog,
  product,
  locale,
  copy,
  initialTheme,
}: LocalizedStudioProps & {
  catalog: StudioCatalog;
  product: GarmentProduct;
  initialTheme: WorkspaceTheme;
}) {
  const compact = useCompactLayout();
  const [gridHost, setGridHost] = useState<HTMLDivElement | null>(null);
  const [desktop, setDesktop] = useDesktopLayout();
  const [liveColumn, setLiveColumn] = useState<{ side: DockSide; width: number } | null>(null);
  const [arranging, setArranging] = useState(false);
  const [arrangePresent, setArrangePresent] = useState(false);
  const [mobileOptions, setMobileOptions] = useState(false);
  if (compact && arranging) setArranging(false);
  if (compact && arrangePresent) setArrangePresent(false);
  if (!compact && mobileOptions) setMobileOptions(false);
  const [focus, setFocus] = useState(false);
  const [panels, setPanels] = usePanelPreferences();
  const [sideExpanded, setSideExpanded] = useState(false);
  const main = useRef<HTMLElement>(null);
  const [mainSize, setMainSize] = useState({
    width: 1200,
    height: 600,
    viewportHeight: 900,
    viewportWidth: 1440,
  });
  const [resizing, setResizing] = useState(false);
  const [liveSheetHeight, setLiveSheetHeight] = useState<number | null>(null);
  const [livePanelWidth, setLivePanelWidth] = useState<number | null>(null);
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
      ...panels,
      library: liveColumn?.side === "left" ? liveColumn.width : desktop.widths.left,
      inspector: liveColumn?.side === "right" ? liveColumn.width : desktop.widths.right,
    },
    collapsed,
  );
  const dock = mobileDock(panels.dock, mainSize.viewportWidth, mainSize.viewportHeight);
  const sideDock = dock === "left" || dock === "right";
  const shortLandscape =
    mainSize.viewportWidth >= 700 &&
    mainSize.viewportWidth < 1000 &&
    mainSize.viewportHeight <= 500;
  const narrowSide = sideDock && mainSize.viewportWidth < 700;
  const rail = narrowSide && !sideExpanded;
  const snaps =
    sideDock && !narrowSide
      ? sideSheetSizes(mainSize.height)
      : sheetSizes(mainSize.viewportHeight, mainSize.height);
  const mobileWidth = mobilePanelWidth(
    mainSize.viewportWidth - 16,
    panels.mobileWidth,
    (sideDock && !narrowSide) || (dock === "floating" && shortLandscape),
  );
  const changePanels = (patch: Partial<PanelPreferences>) => {
    if (patch.dock && patch.dock !== panels.dock) setSideExpanded(false);
    setPanels(patch);
  };
  const expanded = panels.size === "expanded";
  const [camera, setCamera] = useState<Camera>(initialCamera);
  const previousCamera = useRef(initialCamera);
  const revealPlacement = useRef<((transform: Transform) => void) | null>(null);
  const [theme, setTheme] = useWorkspaceTheme(initialTheme);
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
  const [extraInspection, setExtraInspection] = useState<LibraryInspection | null>(null);
  const [previousSelection, setPreviousSelection] = useState(selectedIds);
  if (selectedIds !== previousSelection) {
    setPreviousSelection(selectedIds);
    if (
      selectedIds &&
      !(compact && workspace.panel === "inspector" && workspace.inspectorTab === "layers")
    )
      setWorkspace((current) => ({ ...current, inspectorTab: "element" }));
  }
  const restorePanelFocus = useRef<string | null>(null);
  useEffect(() => {
    if (workspace.panel === null && restorePanelFocus.current) {
      document.getElementById(restorePanelFocus.current)?.focus({ preventScroll: true });
      restorePanelFocus.current = null;
    }
  }, [workspace.panel]);
  const variant = variants.find((item) => item.id === project.garment.variantId)!;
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
      if (narrowSide) setSideExpanded(true);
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
  const closePanel = () => {
    setMobileOptions(false);
    setSideExpanded(false);
    update({ panel: null });
  };
  const mobileDestination = (destination: "properties" | "layers") => {
    setMobileOptions(false);
    if (narrowSide) setSideExpanded(true);
    restorePanelFocus.current =
      destination === "layers" ? "ds-toggle-layers" : "ds-toggle-inspector";
    update({
      panel: "inspector",
      inspectorTab:
        destination === "layers"
          ? "layers"
          : workspace.inspectorTab !== "layers"
            ? workspace.inspectorTab
            : selectedIds || workspace.inspectedArtworkId || extraInspection
              ? "element"
              : "garment",
    });
  };
  useEffect(() => () => editor.controller.cancelTextEdit(), [locale, editor.controller]);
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
      if (document.querySelector(".ds-canvas :popover-open")) return;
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
  const library = (
    <AssetLibrary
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
      onInspectVector={(item) => inspectLibraryItem(item, !compact)}
      onAdd={(id) => {
        setExtraInspection(null);
        editor.controller.add(editor.state.activeSide, id);
        update({ inspectedArtworkId: id, inspectorTab: "element" });
      }}
      onPlaceUpload={(assetId) => {
        const object = editor.controller.addUpload(editor.state.activeSide, assetId);
        revealPlacement.current?.(object.transform);
      }}
      onPlaceText={(settings) => {
        const object = editor.controller.addText(editor.state.activeSide, settings);
        revealPlacement.current?.(object.transform);
        update({ inspectedArtworkId: null, inspectorTab: "element" });
      }}
      onVectorPlaced={(transform) => {
        revealPlacement.current?.(transform);
        update({ inspectedArtworkId: null, inspectorTab: "element" });
      }}
    />
  );
  const inspector = (section?: "properties" | "layers") => (
    <Inspector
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
      tab={workspace.inspectorTab}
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
  const tools = (
    <div className="ds-panel-toggles" aria-label={copy.panels}>
      <button
        id="ds-toggle-library"
        type="button"
        aria-expanded={workspace.panel === "library"}
        aria-controls="ds-library-panel"
        onClick={() => (workspace.panel === "library" ? closePanel() : openPanel("library"))}
      >
        <Icon name="image" />
        {copy.tools.library}
      </button>
      <button
        id="ds-toggle-upload"
        type="button"
        aria-controls="ds-library-panel"
        aria-expanded={workspace.panel === "library" && workspace.section === "upload"}
        onClick={() => {
          if (narrowSide) setSideExpanded(true);
          restorePanelFocus.current = "ds-toggle-upload";
          update({ panel: "library", section: "upload" });
        }}
      >
        <StudioIcon name="upload" />
        {copy.tools.upload}
      </button>
      <button
        id="ds-toggle-inspector"
        type="button"
        aria-expanded={workspace.panel === "inspector"}
        aria-controls="ds-inspector-panel"
        onClick={() => mobileDestination("properties")}
      >
        <Icon name="adjustments" />
        {copy.tools.inspector}
      </button>
      <button
        id="ds-toggle-layers"
        type="button"
        aria-controls="ds-inspector-panel"
        aria-expanded={workspace.panel === "inspector" && workspace.inspectorTab === "layers"}
        onClick={() => {
          if (narrowSide) setSideExpanded(true);
          mobileDestination("layers");
        }}
      >
        <StudioIcon name="layers" />
        {copy.layers.title}
      </button>
    </div>
  );
  return (
    <div
      className="ds-page"
      data-document-revision={project.revision}
      data-undo-count={editor.state.undoCount}
      data-redo-count={editor.state.redoCount}
      data-focus={focus}
      data-resizing={resizing}
      data-panel-dock={dock}
      data-panel-side={sideDock}
      data-panel-rail={rail}
      data-panel-side-expanded={narrowSide && sideExpanded}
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
      <header className="ds-header">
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
              <SaveStatus copy={copy} />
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
          <button
            id="ds-arrange-workspace"
            type="button"
            className={`ds-arrange-trigger${compact ? " ds-sheet-settings" : ""}`}
            aria-expanded={compact ? mobileOptions : arranging}
            aria-haspopup={compact ? undefined : "dialog"}
            aria-controls={
              compact ? "ds-panel-options" : arrangePresent ? "ds-arrange-dialog" : undefined
            }
            aria-label={copy.arrangement.title}
            title={compact ? copy.panelPosition : copy.arrangement.title}
            onClick={() => {
              if (compact) {
                if (!workspace.panel) {
                  openPanel("library");
                  restorePanelFocus.current = "ds-arrange-workspace";
                }
                if (rail) setSideExpanded(true);
                setMobileOptions(!mobileOptions);
              } else {
                setArrangePresent(true);
                setArranging(!arranging);
              }
            }}
          >
            <StudioIcon name="panel" />
            <span>{copy.arrangement.title}</span>
          </button>
        </div>
        <div className="ds-header-utilities">
          <AppearanceControl copy={copy} theme={theme} onTheme={setTheme} />
          <LanguageSwitcher locale={locale} label={copy.language} />
        </div>
      </header>
      <main
        ref={main}
        id="main-content"
        className="ds-layout"
        tabIndex={-1}
        style={
          {
            "--ds-left-width": `${widths.library}px`,
            "--ds-right-width": `${widths.inspector}px`,
            "--ds-sheet-height": `${liveSheetHeight ?? snaps[panels.size]}px`,
            "--ds-mobile-width": `${livePanelWidth ?? mobileWidth.value}px`,
          } as CSSProperties
        }
      >
        <div className="ds-grid-plane" ref={setGridHost} aria-hidden="true" />
        {!compact && column("left")}
        <div
          className="ds-center"
          dir={direction(locale)}
          role={focus ? "dialog" : undefined}
          aria-modal={focus ? true : undefined}
          aria-label={focus ? copy.fullscreen : undefined}
        >
          <Workspace
            gridHost={gridHost}
            editor={editor}
            resizingColumns={resizing}
            compact={compact}
            focus={focus}
            onFocus={toggleFocus}
            tools={compact && !workspace.panel && !focus ? tools : null}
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
            onPanelChange={openPanel}
            layersActive={workspace.inspectorTab === "layers"}
            onDestination={mobileDestination}
            options={mobileOptions}
            setOptions={setMobileOptions}
            dock={dock}
            rail={rail}
            narrowSide={narrowSide}
            onSideExpanded={setSideExpanded}
            mobileWidth={mobileWidth}
            shortLandscape={shortLandscape}
            locale={locale}
            copy={copy}
            panel={workspace.panel}
            suspended={focus}
            preferences={panels}
            onPreferences={changePanels}
            snaps={snaps}
            onLiveHeight={setLiveSheetHeight}
            liveHeight={liveSheetHeight}
            liveWidth={livePanelWidth}
            onLiveWidth={setLivePanelWidth}
            onDragging={setResizing}
            onClose={closePanel}
            library={library}
            inspector={inspector()}
          />
        )}
      </main>
      {!compact && arrangePresent && (
        <ArrangeWorkspace
          open={arranging}
          onClosed={() => setArrangePresent(false)}
          layout={desktop}
          onChange={setDesktop}
          locale={locale}
          copy={copy}
          onClose={() => setArranging(false)}
        />
      )}
      <WorkflowBar locale={locale} copy={copy} product={product} variant={variant} />
    </div>
  );
}
