"use client";

import Image from "next/image";
import { propertyGuides, siteGuides } from "./rabbit/site-help";
import { isHood, hoodViewFor, hoodOffset, shiftTransform } from "./editor/hood-view";
import Link from "next/link";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type TransitionEvent,
} from "react";
import { initializeLogoMotion } from "@/modules/landing/motion/logo-motion";
import { usePanelPreferences } from "./use-panel-preferences";
import { useDesktopLayout } from "./use-desktop-layout";
import { DesktopPanels } from "./components/desktop-panels";
import { usePerformance } from "./use-performance";
import { ArrangeWorkspace } from "./components/arrange-workspace";
import { sheetSizes } from "./panel-layout";
import { initialCamera, type Camera } from "./camera";
import { useWorkspaceTheme } from "./use-workspace-theme";
import { Icon } from "@/components/icon";
import { useStudioLanguage, type StudioDictionaries } from "./components/studio-language";
import { assets } from "@/modules/landing/assets";
import { direction } from "@/i18n/config";
import { availableVariants, compatibleArtworks } from "./catalog/selectors";
import { initialWorkspace } from "./state";
import { InspectSelection, useEditor } from "./editor/use-editor";
import { useEntering } from "./entrance/gate";
import { notifyStudio, resolveStudioNotice } from "./components/studio-toast";
import { insertDraft, placementFailure, type PlaceDraft } from "./components/placement-draft";
import { vectorName } from "./editor/vector-catalog";
import type { Transform } from "./editor/document";
import { AssetLibrary, ToolIcon } from "./components/asset-library";
import { Inspector } from "./components/inspector";
import { usePresentedVariant } from "./components/garment-presentation";
import type { LibraryInspection } from "./components/placement-inspector";
import { Workspace } from "./components/workspace";
import { ReviewScreen } from "./review/review-screen";
import { ReviewProgress, MissingDesign } from "./review/review-progress";
import { useReviewStep } from "./review/use-review-step";
import { unlockRabbitAudio } from "./rabbit/sound";
import { RabbitChat } from "./rabbit/chat";
import { WorkflowBar } from "./components/workflow-bar";
import { StudioIcon } from "./components/studio-icon";
import { MobileTools, useCompactLayout } from "./components/responsive-panel";
import { MobileTabMenu, type MobileTab } from "./components/mobile-panel-tabs";
import { SaveStatus } from "./components/save-status";
import { useProjectWorkspace } from "./projects/use-project-workspace";
import { ProjectDialog } from "./projects/project-dialog";
import { ProjectFeedback } from "./projects/project-feedback";
import { AppearanceControl, WelcomeAppearance } from "./components/appearance-control";
import { StudioBackground } from "./components/studio-background";
import { rememberView } from "./preferences";
import { useStudioFileDrops } from "./components/use-studio-file-drops";
import type {
  GarmentProduct,
  Panel,
  StudioCatalog,
  WorkspaceState,
  WorkspaceTheme,
  ViewMode,
} from "./types";

const holdCamera = () => {};

export function StudioShell({
  catalog,
  product,
  dictionaries,
  initialTheme,
  initialView,
}: {
  dictionaries: StudioDictionaries;
  catalog: StudioCatalog;
  product: GarmentProduct;
  initialTheme: WorkspaceTheme;
  initialView: ViewMode;
}) {
  const { locale, copy, toggle, switchLanguage } = useStudioLanguage(dictionaries);
  useStudioFileDrops();
  const compact = useCompactLayout();
  const { reviewing, entered, review, edit } = useReviewStep();
  const [gridHost, setGridHost] = useState<HTMLDivElement | null>(null);
  const { mode, quality, setMode } = usePerformance();
  const [rabbitOpen, setRabbitOpen] = useState(false);
  const [metRabbit, setMetRabbit] = useState(false);
  const [returnToChat, setReturnToChat] = useState(false);
  const [colorOpen, setColorOpen] = useState(false);
  const [arranging, setArranging] = useState(false);
  const [arrangePresent, setArrangePresent] = useState(false);
  if (compact && arranging) setArranging(false);
  if (compact && arrangePresent) setArrangePresent(false);
  const [placementAnnouncement, announcePlacement] = useState("");
  const entering = useEntering();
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
  const [desktop, setDesktop, needsLayout, previewDesktop, savedDesktop] = useDesktopLayout(
    defaultColumnWidth,
    locale,
  );
  const [showPalette, setShowPalette] = useState(false);
  useEffect(() => {
    if (!compact || !needsLayout) return;
    try {
      if (localStorage.getItem("onyx-studio-welcome-v1")) return;
      const frame = requestAnimationFrame(() => setShowPalette(true));
      return () => cancelAnimationFrame(frame);
    } catch {
      /* The regular theme control is always available. */
    }
  }, [compact, needsLayout]);
  const dismissPalette = () => {
    setShowPalette(false);
    try {
      localStorage.setItem("onyx-studio-welcome-v1", "seen");
    } catch {
      /* Session only. */
    }
  };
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
      if (
        !document.activeElement?.closest(".ds-conversation") &&
        viewport.scale === 1 &&
        innerHeight - viewport.height > 100
      ) {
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
  const [camera, setCamera] = useState<Camera>(initialCamera);
  const previousCamera = useRef(initialCamera);
  const revealPlacement = useRef<((transform: Transform, ensureVisible?: boolean) => void) | null>(
    null,
  );
  const pendingPlacement = useRef<{ id: string; transform: Transform } | null>(null);
  const lastTrigger = useRef<{ button: HTMLButtonElement; at: number } | null>(null);
  const studioRoot = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useWorkspaceTheme(initialTheme, studioRoot);
  useEffect(() => {
    const sync = () => studioRoot.current?.toggleAttribute("data-inactive", document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);
  useEffect(() => initializeLogoMotion(), []);
  const variants = availableVariants(product);
  const editor = useEditor(catalog, product.id, variants[0]!.id, initialView);
  const [workspaceState, setWorkspace] = useState<WorkspaceState>(() =>
    initialWorkspace(catalog.categories[0]?.id ?? ""),
  );
  const [extraInspection, setExtraInspection] = useState<LibraryInspection | null>(null);
  const [actionDock, setActionDock] = useState<HTMLDivElement | null>(null);
  // Insertion and layer commands may select objects without navigating away from Layers.
  // Properties belong to a deliberate activation for this exact selection.
  function inspectSelection() {
    const { selection, activeSide } = editor.controller.getSnapshot();
    if (!selection[activeSide].length) return;
    setExtraInspection(null);
    if (focus) setFocus(false);
    openPanel("inspector");
    setWorkspace((current) =>
      current.inspectorTab === "element" && !current.inspectedArtworkId
        ? current
        : { ...current, inspectedArtworkId: null, inspectorTab: "element" },
    );
  }
  const project = editor.state.project;
  const selectedIds = editor.state.selection[editor.state.activeSide].join(",");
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
      : (workspace.section ?? "home");
  const expanded = panelSize === "expanded";
  const snaps = sheetSizes(mainSize.viewportHeight, mainSize.height);
  const selectionKey = editor.state.activeSide + ":" + selectedIds;
  const [lastSelection, setLastSelection] = useState(selectionKey);
  if (lastSelection !== selectionKey) setLastSelection(selectionKey);
  if ((!selectedIds || lastSelection !== selectionKey) && workspace.inspectorTab === "element") {
    setWorkspace({ ...workspaceState, inspectorTab: "layers" });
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
      setReturnToChat(false);
      setRabbitOpen(false);
      restorePanelFocus.current = `ds-toggle-${panel}`;
      update({ panel });
    } else {
      const id = panel === "library" ? "library" : "layers";
      setDesktop((current) =>
        current.collapsed[id]
          ? { ...current, collapsed: { ...current.collapsed, [id]: false } }
          : current,
      );
    }
  };
  const selectMobileTab = (tab: MobileTab) => {
    setReturnToChat(false);
    setRabbitOpen(false);
    lastTrigger.current = null;
    setColorOpen(false);
    if (tab === "properties" || tab === "layers") {
      restorePanelFocus.current = "ds-toggle-inspector";
      update({
        panel: "inspector",
        inspectorTab:
          tab === "layers"
            ? "layers"
            : workspace.inspectorTab === "placement" && (artwork || extraInspection)
              ? "placement"
              : selectedObject
                ? "element"
                : "garment",
      });
    } else {
      restorePanelFocus.current = "ds-toggle-library";
      update({ panel: "library", section: tab === "home" ? null : tab });
    }
  };
  const closePanel = () => {
    setReturnToChat(false);
    update({ panel: null });
  };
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
  const firstVisit =
    projects.ready &&
    needsLayout &&
    !projects.session.recovered &&
    !projects.session.saved &&
    !projects.dirty &&
    !projects.session.skipWelcome;
  useEffect(() => () => editor.controller.cancelTextEdit(), [editor.controller]);
  // Fit and restore synchronously. Animate only the chrome and the registered
  // composition, leaving the measured viewport and its pointer mapping intact.
  const lastFocus = useRef(focus);
  useLayoutEffect(() => {
    if (lastFocus.current === focus) return;
    lastFocus.current = focus;
    const root = studioRoot.current;
    if (
      !root ||
      document.hidden ||
      quality === "low" ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const options = {
      duration: quality === "high" ? 230 : 160,
      easing: "cubic-bezier(.2,.8,.25,1)",
    };
    const animations = Array.from(
      root.querySelectorAll(
        ".ds-workspace-actions,.ds-command-bank,.ds-context-toolbar,.ds-header,.ds-workflow,.ds-panel-host",
      ),
      (node) =>
        node.animate(
          [
            { opacity: 0.42, translate: "0 4px" },
            { opacity: 1, translate: "0 0" },
          ],
          options,
        ),
    );
    const garment = root.querySelector(".ds-garments");
    if (garment) animations.push(garment.animate([{ opacity: 0.83 }, { opacity: 1 }], options));
    return () => animations.forEach((animation) => animation.cancel());
  }, [focus, quality]);
  const toggleFocus = () => {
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
    const nativeExit = () => {
      if (!document.fullscreenElement) exitFocus();
    };
    document.addEventListener("fullscreenchange", nativeExit);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("fullscreenchange", nativeExit);
      document.removeEventListener("keydown", escape, true);
      document.getElementById("ds-fullscreen")?.focus({ preventScroll: true });
    };
  }, [focus, editor.controller]);
  function inspectLibraryItem(item: LibraryInspection, showProperties: boolean) {
    setExtraInspection(item);
    update({ inspectedArtworkId: null, inspectorTab: "placement" });
    if (showProperties) openPanel("inspector");
  }
  const placeDraft: PlaceDraft = (draft, side, activation) => {
    const trigger = activation?.currentTarget;
    const now = activation?.timeStamp ?? 0;
    if (trigger && lastTrigger.current?.button === trigger && now - lastTrigger.current.at < 450)
      return null;
    const { controller } = editor;
    try {
      const object = insertDraft(controller, draft, side);
      if (side === "back" && isHood(object.garmentPart)) controller.setHoodView("natural");
      if (editor.state.view !== "both" && editor.state.view !== side) controller.setView(side);
      if (trigger) lastTrigger.current = { button: trigger, at: now };
      const transform = shiftTransform(
        object.transform,
        hoodOffset(hoodViewFor(editor.state, side), object.garmentPart),
      );
      if (compact && !pinned) pendingPlacement.current = { id: object.id, transform };
      else if (compact || draft.kind !== "artwork" || object.garmentPart === "hood")
        revealPlacement.current?.(transform);
      setExtraInspection(null);
      setColorOpen(false);
      update({
        section: null,
        inspectedArtworkId: null,
        inspectorTab: "layers",
        ...(compact && !pinned && { panel: null }),
      });
      if ((!compact || pinned) && workspace.section)
        requestAnimationFrame(() =>
          document.getElementById("ds-tool-" + workspace.section)?.focus({ preventScroll: true }),
        );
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
  const showColor = () => {
    openPanel("library");
    setColorOpen(true);
    update({ section: null });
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
      colorOpen={!compact && colorOpen}
      onColor={showColor}
      onSection={(section) => {
        lastTrigger.current = null;
        setColorOpen(false);
        update({ section });
      }}
      onInspect={(inspectedArtworkId) => {
        setExtraInspection(null);
        update({ inspectedArtworkId, inspectorTab: "placement" });
        openPanel("inspector");
      }}
      onInspectUpload={(id) => inspectLibraryItem({ kind: "upload", id }, true)}
      onPlace={placeDraft}
    >
      {!compact && colorOpen && inspector("garment")}
    </AssetLibrary>
  );
  function inspector(section?: "properties" | "layers" | "garment") {
    return (
      <Inspector
        onPlace={placeDraft}
        editor={editor}
        compact={compact}
        section={section}
        actionDock={actionDock}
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
  }
  const tool = colorOpen ? "garment" : workspace.section;
  const editing = workspace.inspectorTab === "element" && !!selectedIds;
  const inspecting = workspace.inspectorTab === "placement" && !!(artwork || extraInspection);
  const inspectionTitle =
    extraInspection?.kind === "upload"
      ? copy.imagePreview.title
      : copy.imagePreview[extraInspection?.kind ?? "artwork"];
  function openSaved() {
    if (reviewing) edit();
    if (compact) selectMobileTab("saved");
    else {
      openPanel("library");
      setColorOpen(false);
      update({ section: "saved" });
    }
  }
  function inspectorTitle() {
    if (selectedIds.includes(",")) return copy.navigation.multiple;
    switch (selectedObject?.kind) {
      case "text":
        return copy.library.text;
      case "sticker":
      case "shape":
        return vectorName(selectedObject, locale);
      case "artwork":
        return (
          artworks.find((item) => item.id === selectedObject.artwork.id)?.name[locale] ??
          selectedObject.name
        );
      default:
        return selectedObject?.name || artwork?.name[locale] || copy.navigation.edit;
    }
  }
  return (
    <InspectSelection value={inspectSelection}>
      <div
        className="ds-page"
        inert={entering || !projects.ready}
        data-restoring={!projects.ready}
        onClickCapture={(event) => {
          if (
            showPalette &&
            event.target instanceof Element &&
            !event.target.closest(".ds-welcome-appearance")
          )
            dismissPalette();
          // WebKit can activate a button without focusing it. Register the actual
          // launcher before showModal() stores the element to focus on dismissal.
          const target = event.target;
          if (target instanceof Element) {
            target
              .closest<HTMLButtonElement>('button[aria-haspopup="dialog"]')
              ?.focus({ preventScroll: true });
          }
        }}
        onDragStartCapture={(event) => {
          const el = event.target;
          if (
            el instanceof Element &&
            el.closest("img, svg, a") &&
            !el.closest('[draggable="true"], [contenteditable], [data-copyable]')
          )
            event.preventDefault();
        }}
        data-layout={desktop.preset}
        data-performance-mode={mode}
        data-performance={quality}
        ref={studioRoot}
        data-review={reviewing}
        data-document-revision={project.revision}
        data-undo-count={editor.state.undoCount}
        data-redo-count={editor.state.redoCount}
        data-focus={focus}
        data-resizing={resizing}
        data-panel-dock="bottom"
        data-library-collapsed={desktop.collapsed.library}
        data-inspector-collapsed={desktop.collapsed.layers}
        data-panel-expanded={expanded}
        data-locale={locale}
        data-theme={theme}
        data-panel-open={workspace.panel !== null}
      >
        <StudioBackground theme={theme} />
        <header className="ds-header" inert={!reviewing && panelFullscreen}>
          <div className="ds-header-start">
            <div className="ds-brand">
              <Link className="brand-logo" href={`/${locale}`} aria-label={copy.home}>
                <Image
                  draggable={false}
                  {...assets.logo[theme === "light" ? "navy" : "light"]}
                  alt="ONYX"
                  sizes="88px"
                  loading="eager"
                />
              </Link>
              <div className="ds-title-status">
                {!reviewing && <h1>{copy.title}</h1>}
                <SaveStatus copy={copy} state={projects.status} />
              </div>
            </div>
          </div>
          {reviewing ? (
            <ReviewProgress copy={copy} locale={locale} edit={edit} />
          ) : (
            <div className="ds-header-workspace">
              <Link
                className="ds-home-link"
                href={`/${locale}`}
                aria-label={copy.backHome}
                title={copy.backHome}
              >
                <Icon name="home" />
                <span>{copy.navigation.home}</span>
              </Link>
              {!compact && (
                <button
                  id="ds-arrange-workspace"
                  type="button"
                  className="ds-arrange-trigger"
                  aria-expanded={arranging}
                  aria-haspopup="dialog"
                  aria-controls={arrangePresent ? "ds-arrange-dialog" : undefined}
                  aria-label={copy.arrangement.title}
                  onClick={(event) => {
                    // WebKit pointer clicks leave the previous control focused. Remember this opener.
                    event.currentTarget.focus({ preventScroll: true });
                    setArrangePresent(true);
                    setArranging(!arranging);
                  }}
                >
                  <StudioIcon name="panel" />
                  <span>{copy.navigation.arrange}</span>
                </button>
              )}
            </div>
          )}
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
        {compact && !entering && firstVisit && !reviewing && showPalette && !workspace.panel && (
          <WelcomeAppearance
            theme={theme}
            copy={copy}
            onTheme={setTheme}
            onClose={dismissPalette}
            closeLabel={projects.copy.close}
          />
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
              "--ds-sheet-height": `${snaps[panelSize]}px`,
            } as CSSProperties
          }
        >
          <div className="ds-grid-plane" ref={setGridHost} aria-hidden="true" />
          {!compact && (
            <DesktopPanels
              controller={editor.controller}
              locale={locale}
              copy={copy}
              layout={desktop}
              onChange={setDesktop}
              onResizing={setResizing}
              onPreview={previewDesktop}
              width={mainSize.viewportWidth}
              height={mainSize.height}
              library={{
                title:
                  tool === "garment"
                    ? copy.properties.color
                    : tool
                      ? copy.library[tool]
                      : copy.library.title,
                icon: tool ? <ToolIcon section={tool} /> : <StudioIcon name="folder" />,
                scrollKey: tool ?? "home",
                back: tool
                  ? () => {
                      setColorOpen(false);
                      update({ section: null });
                    }
                  : undefined,
                content: library,
              }}
              layers={{
                title: editing
                  ? inspectorTitle()
                  : inspecting
                    ? inspectionTitle
                    : copy.layers.title,
                icon: editing ? (
                  <Icon name="adjustments" />
                ) : (
                  <StudioIcon name={inspecting ? "previewImage" : "layers"} />
                ),
                scrollKey: editing ? selectedIds : inspecting ? "inspect" : "list",
                back: editing || inspecting ? () => update({ inspectorTab: "layers" }) : undefined,
                content: inspector(editing || inspecting ? "properties" : "layers"),
                footer: editing ? (
                  <div className="ds-action-dock" ref={setActionDock} />
                ) : undefined,
              }}
            />
          )}
          <div
            className="ds-center"
            inert={panelFullscreen}
            dir={direction(locale)}
            role={focus ? "dialog" : undefined}
            aria-modal={focus ? true : undefined}
            aria-label={focus ? copy.fullscreen : undefined}
          >
            <Workspace
              layout={desktop.preset}
              dockSide={desktop.side}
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
              onView={(view) => {
                editor.controller.setView(view);
                rememberView(view);
              }}
              camera={camera}
              onCamera={arrangePresent || (firstVisit && !compact) ? holdCamera : setCamera}
              revealPlacement={revealPlacement}
            />
          </div>

          {compact && (
            <MobileTools
              locale={locale}
              copy={copy}
              panel={workspace.panel}
              suspended={focus}
              reviewing={reviewing}
              tab={mobileTab}
              onTab={selectMobileTab}
              pinned={pinned}
              fullscreen={fullscreen}
              onPin={togglePin}
              onFullscreen={toggleFullscreen}
              onChat={
                returnToChat && !focus && !reviewing
                  ? () => {
                      closePanel();
                      unlockRabbitAudio();
                      setRabbitOpen(true);
                    }
                  : undefined
              }
              onClose={closePanel}
              library={library}
              inspector={inspector()}
            />
          )}
        </main>
        {!entering && !compact && !reviewing && (arrangePresent || firstVisit) && (
          <ArrangeWorkspace
            open={arranging || firstVisit}
            onboarding={firstVisit}
            theme={theme}
            onTheme={setTheme}
            clip={editor.state.clipGarment}
            onClip={(v) => editor.controller.setClip(v)}
            performanceMode={mode}
            performanceQuality={quality}
            onPerformanceMode={setMode}
            onClosed={() => setArrangePresent(false)}
            layout={savedDesktop}
            onPreview={previewDesktop}
            onChange={setDesktop}
            locale={locale}
            copy={copy}
            onClose={() => setArranging(false)}
          />
        )}
        {(!compact || workspace.panel === null) && (
          <WorkflowBar
            rabbitOpen={rabbitOpen}
            onRabbit={() => {
              unlockRabbitAudio();
              setMetRabbit(true);
              setRabbitOpen((v) => !v);
            }}
            onReview={() => {
              if (editor.controller.getGesture() || projects.busy) return;
              if (projects.restored || (projects.notice && !projects.noticeIssue))
                projects.dismiss();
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
        {metRabbit && (
          <RabbitChat
            switchLanguage={switchLanguage}
            setTheme={setTheme}
            activeTool={
              compact && workspace.panel === null
                ? undefined
                : workspace.panel === "inspector"
                  ? workspace.inspectorTab === "garment"
                    ? "color"
                    : workspace.inspectorTab
                  : tool === "garment"
                    ? "color"
                    : (tool ?? (editing ? "element" : inspecting ? "placement" : undefined))
            }
            open={rabbitOpen}
            setOpen={setRabbitOpen}
            locale={locale}
            controller={editor.controller}
            bar={!compact || workspace.panel === null}
            hidden={reviewing || focus || arrangePresent}
            quality={quality}
            busy={!!projects.busy || reviewing || arranging || resizing || sheetResizing}
            save={() => projects.save()}
            navigate={(id) => {
              if (
                propertyGuides.has(id) ||
                id === "layers" ||
                id === "transfer" ||
                id === "stack"
              ) {
                setColorOpen(false);
                openPanel("inspector");
                setReturnToChat(compact);
                update({ inspectorTab: "layers", inspectedArtworkId: null });
                return;
              }
              if (id === "review" || id === "undo" || Object.hasOwn(siteGuides, id)) {
                if (compact) closePanel();
                return;
              }
              if (id === "color") {
                if (!compact) showColor();
                else {
                  openPanel("inspector");
                  setReturnToChat(true);
                  update({ inspectorTab: "garment", inspectedArtworkId: null });
                }
                return;
              }
              setColorOpen(false);
              if (
                id !== "artwork" &&
                id !== "shapes" &&
                id !== "text" &&
                id !== "upload" &&
                id !== "saved"
              )
                return;
              openPanel("library");
              setReturnToChat(compact);
              update({
                section: id,
                ...(id === "artwork" && {
                  categoryId: artworks[0]?.categoryId ?? workspace.categoryId,
                }),
              });
            }}
          />
        )}
        {reviewing &&
          (entered || project.revision || projects.session.saved || projects.session.recovered ? (
            <ReviewScreen
              key={project.id}
              locale={locale}
              copy={copy}
              editor={editor}
              product={product}
              projects={projects}
              onEdit={(side, id) => {
                if (side) {
                  editor.controller.setView(side);
                  if (id) {
                    editor.controller.select(side, [id]);
                    openPanel("inspector");
                    update({ inspectorTab: "layers" });
                  }
                }
                edit();
              }}
            />
          ) : (
            <MissingDesign locale={locale} copy={copy} edit={edit} openSaved={openSaved} />
          ))}
        {!entering && projects.prompt && (
          <ProjectDialog
            key={projects.prompt.key}
            question={projects.prompt.question}
            answer={projects.prompt.answer}
            copy={projects.copy}
          />
        )}
        <span className="ds-accessible-help" role="status" aria-atomic="true">
          {!entering && placementAnnouncement}
        </span>
        <ProjectFeedback
          reviewing={reviewing}
          compact={compact}
          projects={projects}
          onOpen={openSaved}
        />
      </div>
    </InspectSelection>
  );
}
