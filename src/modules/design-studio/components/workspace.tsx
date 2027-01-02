import { Playback, ModelOptions, ViewMenu, type ModelView } from "../three/view-menu";
import { PreviewMode } from "../three/preview";
import { HoodToggle } from "./hood-view-menu";
import { vectorRegistration } from "../editor/garment-parts";
import { destination } from "../rabbit/guide";
import { createPortal } from "react-dom";
import { GarmentScene } from "./garment-scene";
import type { DockSide, Preset } from "../desktop-layout";
import type { Editor } from "../editor/use-editor";
import { ContextToolbar } from "../editor/context-toolbar";
import { apply, documentToClient, identity, type SurfaceGeometry } from "../editor/coordinates";
import { bounds } from "../editor/controller";
import { needsViewportPaint } from "../editor/paint-extent";
import type { Transform } from "../editor/document";
import { boundCamera, initialCamera, zoomAt, type Camera } from "../camera";
import { useCameraNavigation } from "../use-camera-navigation";
import { useStudioGuides } from "../use-studio-guides";
import { rotationCopy } from "../editor/rotation-copy";
import { RotationReadout } from "../editor/rotation-readout";
import { gridSpacing } from "../grid";
import "./studio-guides.css";
import {
  memo,
  useEffect,
  useLayoutEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from "react";
import { Icon } from "@/components/icon";
import { MobileMenu, type MobileMenuItem } from "./mobile-menu";
import { StudioIcon } from "./studio-icon";
import { fitViewport, type PaintViewport } from "../viewport";
import type {
  AvailableVariant,
  LocalizedStudioProps,
  ViewMode,
  WorkspaceState,
  WorkspaceTheme,
} from "../types";

const Scene = memo(GarmentScene);

interface Props extends LocalizedStudioProps {
  controls: ModelView;
  practice: boolean;
  reviewing: boolean;
  gridHost: HTMLElement | null;
  editor: Editor;
  layout: Preset;
  dockSide: DockSide;
  resizingColumns: boolean;
  variant: AvailableVariant;
  workspace: WorkspaceState;
  theme: WorkspaceTheme;
  onView: (view: ViewMode) => void;
  camera: Camera;
  onCamera: (camera: Camera) => void;
  revealPlacement: Ref<(transform: Transform, ensureVisible?: boolean) => void>;
  focus: boolean;
  onFocus: () => void;
  compact: boolean;
  onCanvasTap?: () => void;
}
export function Workspace({
  controls,
  practice,
  reviewing,
  gridHost,
  layout,
  dockSide,
  editor,
  resizingColumns,
  locale,
  copy,
  variant,
  workspace,
  theme,
  onView,
  camera: committedCamera,
  onCamera,
  revealPlacement,
  focus,
  onFocus,
  compact,
  onCanvasTap,
}: Props) {
  const model = controls.active;
  useDockedTools(compact, focus, dockSide, layout);
  const viewport = useRef<HTMLDivElement>(null);
  const tap = useRef<{ id: number; x: number; y: number; revision: number; empty: boolean } | null>(
    null,
  );
  const [preferences, saveGuide] = useStudioGuides();
  const [practiceGuides, guide] = useState(preferences);
  const guides = practice ? practiceGuides : preferences;
  const setGuide: typeof saveGuide = practice
    ? (key, value) => guide((old) => ({ ...old, [key]: value }))
    : saveGuide;
  const [railSpace, setRailSpace] = useState(500);
  const [canvasWidth, setCanvasWidth] = useState(0);
  const snapping = guides.grid && guides.snap;
  const [viewportSize, setViewportSize] = useState<PaintViewport | null>(null);
  useEffect(() => {
    const element = viewport.current!;
    const main = element.closest("main")!;
    const page = element.closest(".ds-page")!;
    const canvas = element.closest<HTMLElement>(".ds-canvas")!;
    let size: DOMRectReadOnly | undefined;
    const observer = new ResizeObserver((entries) => {
      size = entries.find((entry) => entry.target === element)?.contentRect ?? size;
      // The stage scales during entry. Its transformed bounds can persist as a
      // stale fit because a transform alone never resizes the layout content box.
      // Measure the grid in layout pixels, independent of the entrance transform.
      const bottom = canvas.querySelector<HTMLElement>(".ds-canvas-bottom")!;
      const style = getComputedStyle(canvas);
      setCanvasWidth(canvas.clientWidth);
      setRailSpace(
        canvas.clientHeight -
          bottom.offsetHeight -
          parseFloat(style.paddingTop) -
          parseFloat(style.paddingBottom) -
          parseFloat(style.rowGap),
      );
      if (!size || !size.width || !size.height) return;
      const column = canvas.getBoundingClientRect();
      const outer = main.getBoundingClientRect();
      const stage = element.closest<HTMLElement>(".ds-stage")!;
      // offsetTop is a layout coordinate. The entry animation can temporarily
      // scale stage.getBoundingClientRect(), without resizing the actual camera.
      let stageTop = 0;
      for (
        let node: HTMLElement | null = stage;
        node && node !== page;
        node = node.offsetParent as HTMLElement | null
      )
        stageTop += node.offsetTop;
      const expanded = !compact && !focus;
      const toLayoutPixels = outer.width > 0 ? main.clientWidth / outer.width : 1;
      const paintLeft = expanded
        ? Math.max(0, (column.left - outer.left) * toLayoutPixels + stage.offsetLeft)
        : 0;
      const next = {
        width: size.width,
        height: size.height,
        paintLeft,
        // The moving panel and view rail partition one fixed workspace bitmap.
        // Calculate its remainder from that outer width to retain fractional splits.
        paintRight: expanded ? Math.max(0, main.clientWidth - (size.width + paintLeft)) : 0,
        paintTop: Math.max(0, stageTop),
        paintBottom: Math.max(0, page.clientHeight - stageTop - size.height),
      };
      setViewportSize((previous) =>
        previous &&
        previous.width === next.width &&
        previous.height === next.height &&
        previous.paintLeft === next.paintLeft &&
        previous.paintRight === next.paintRight &&
        previous.paintTop === next.paintTop &&
        previous.paintBottom === next.paintBottom
          ? previous
          : next,
      );
    });
    observer.observe(element);
    observer.observe(canvas);
    observer.observe(main);
    observer.observe(page);
    for (const panel of main.querySelectorAll(".ds-panel-host")) observer.observe(panel);
    return () => observer.disconnect();
    // Moving a single dock to the opposite edge can shift the stage without
    // resizing it. Re-observe to update the visible paint origin in that case.
  }, [compact, focus, layout, dockSide]);
  const sides = workspace.view === "both" ? (["front", "back"] as const) : [workspace.view];
  const captions = !focus && (!compact || (sides.length > 1 && railSpace >= 200));
  const stacked = Boolean(
    focus && viewportSize && viewportSize.height > viewportSize.width && sides.length > 1,
  );
  const hasHood =
    (model || workspace.view !== "front") &&
    editor.state.project.garment.registration === vectorRegistration;
  const hoodToggle = hasHood && (
    <HoodToggle
      ar={locale === "ar"}
      value={editor.state.hoodView}
      onChange={(mode) => editor.controller.setHoodView(mode)}
    />
  );
  const fitted = viewportSize
    ? fitViewport(
        viewportSize.width,
        viewportSize.height,
        sides.map((side) => variant.mockups[side]),
        { captions, stacked, focus, compact },
      )
    : null;
  const geometry =
    fitted && viewportSize
      ? {
          ...viewportSize,
          contentWidth: fitted.width,
          cloth:
            editor.state.project.garment.registration === vectorRegistration ? fitted : undefined,
          contentHeight: fitted.height,
          minimum: fitted.minimum,
          maximum: fitted.maximum,
        }
      : null;
  const navigation = useCameraNavigation(
    viewport,
    committedCamera,
    geometry,
    onCamera,
    editor.controller,
    snapping,
    Boolean(editor.state.editingText),
  );
  const camera = navigation.camera;
  useEffect(() => {
    editor.controller.cancel();
  }, [
    editor.controller,
    committedCamera.x,
    committedCamera.y,
    committedCamera.zoom,
    viewportSize?.width,
    viewportSize?.height,
  ]);
  const zoom = camera.zoom;
  // Keep ordinary garment-sized bitmaps composited with their mockup during pan.
  // Only expanded bitmaps repaint their visible origin on camera translation.
  // Move the existing texture with its garment during a pinch. Reallocate
  // Konva at final density only when the last pointer is released.
  const paintZoom = navigation.dragging ? committedCamera.zoom : zoom;
  const compactCamera = useMemo(() => ({ ...initialCamera, zoom: paintZoom }), [paintZoom]);
  const paintCamera = sides.some((side) =>
    needsViewportPaint(
      editor.state.project.sides[side],
      side === editor.state.activeSide ? editor.state.transient : undefined,
    ),
  )
    ? camera
    : compactCamera;
  const changeZoom = (value: number) => {
    if (model) {
      controls.camera.action?.(value > controls.scale ? "in" : "out");
      return;
    }
    if (geometry) onCamera(zoomAt(camera, value, { x: 0, y: 0 }, geometry));
  };
  const fit = () => (model ? controls.camera.action?.("fit") : onCamera(initialCamera));
  const displayedZoom = model ? controls.scale : zoom;
  const options = <ModelOptions controls={controls} locale={locale} />;
  const history = (
    <div className="ds-history" role="group" aria-label={copy.workspace.history}>
      <button
        type="button"
        disabled={!editor.state.undoCount}
        onClick={() => editor.controller.history("undo")}
        aria-label={copy.workspace.undo}
        ref={destination("undo")}
        aria-keyshortcuts="Control+Z Meta+Z"
      >
        <StudioIcon name="undo" />
        <span>{copy.workspace.undo}</span>
      </button>
      <span aria-hidden="true" />
      <button
        type="button"
        disabled={!editor.state.redoCount}
        onClick={() => editor.controller.history("redo")}
        aria-label={copy.workspace.redo}
        aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z"
      >
        <StudioIcon name="redo" />
        <span>{copy.workspace.redo}</span>
      </button>
    </div>
  );
  const viewMenu = (
    <ViewMenu
      controls={controls}
      locale={locale}
      copy={copy}
      view={workspace.view}
      onView={onView}
      compact={compact}
    />
  );
  // A short stage wraps the selection commands into a compact group on the same physical edge.
  const contextColumns = railSpace >= 234 ? 1 : railSpace >= 142 ? 2 : railSpace >= 96 ? 3 : 5;
  const mode = navigation.hand ? copy.hand : copy.editor.select;
  const modeLabel = copy.workspace.switchMode
    .replace("{current}", mode)
    .replace("{next}", navigation.hand ? copy.editor.select : copy.hand);
  const guideOption = (
    key: keyof typeof guides,
    label: string,
    icon: MobileMenuItem["icon"],
  ): MobileMenuItem => ({
    id: key,
    label,
    icon,
    selected: guides[key],
    kind: "checkbox",
    keepOpen: true,
    onSelect: () => setGuide(key, !guides[key]),
  });
  const overflowHistory = model && compact && canvasWidth < 405;
  const tools: MobileMenuItem[] = compact
    ? [
        ...(overflowHistory
          ? (["undo", "redo"] as const).map((id) => ({
              id,
              label: copy.workspace[id],
              icon: <StudioIcon name={id} />,
              disabled: !(id === "undo" ? editor.state.undoCount : editor.state.redoCount),
              onSelect: () => editor.controller.history(id),
            }))
          : []),
        guideOption("smart", copy.workspace.smartAlignment, <StudioIcon name="smartAlignment" />),
        guideOption("rotation", rotationCopy[locale].label, <StudioIcon name="rotation" />),
        {
          id: "clip",
          label: copy.editor.clip,
          icon: <StudioIcon name="clip" />,
          kind: "checkbox",
          selected: editor.state.clipGarment,
          keepOpen: true,
          onSelect: () => editor.controller.setClip(!editor.state.clipGarment),
        },
        guideOption("outline", copy.seams.outline, <StudioIcon name="garmentOutline" />),
        guideOption("grid", copy.workspace.grid, <Icon name="grid" />),
        ...(guides.grid
          ? [guideOption("snap", copy.workspace.snap, <StudioIcon name="magnet" />)]
          : []),
        {
          id: "zoomOut",
          label: copy.workspace.zoomOut,
          icon: <StudioIcon name="minus" />,
          disabled: model ? displayedZoom <= 60 : !fitted || zoom <= fitted.minimum,
          separatorBefore: true,
          keepOpen: true,
          onSelect: () => changeZoom(displayedZoom - 25),
        },
        {
          id: "zoomIn",
          label: copy.workspace.zoomIn,
          icon: <StudioIcon name="plus" />,
          disabled: model ? displayedZoom >= 600 : !fitted || zoom >= fitted.maximum,
          keepOpen: true,
          onSelect: () => changeZoom(displayedZoom + 25),
        },
      ]
    : [];
  const modeTools = (
    <div className="ds-canvas-tools" role="group" aria-label={copy.canvasTools}>
      <button
        type="button"
        className="ds-select-tool"
        aria-label={copy.editor.select}
        aria-pressed={!navigation.hand}
        onClick={() => {
          if (navigation.hand) navigation.toggleHand();
        }}
      >
        <StudioIcon name="selectPointer" />
        <span>{copy.editor.select}</span>
      </button>
      <button
        type="button"
        className="ds-hand"
        aria-label={copy.hand}
        aria-pressed={navigation.hand}
        onClick={() => {
          navigation.toggleHand();
        }}
        data-tooltip={
          model
            ? locale === "ar"
              ? "اسحب فوق الطباعة باليد أو بمفتاح المسافة. زر الفأرة الأيمن للتدوير"
              : "Hand or Space to pan over prints. Right drag to rotate"
            : `${copy.hand} · ${copy.handHint}`
        }
      >
        <StudioIcon name="hand" />
        <span>{copy.hand}</span>
      </button>
    </div>
  );
  const activeIndex = sides.indexOf(editor.state.activeSide);
  const source = editor.state.project.sides[editor.state.activeSide].space;
  const toolbarGeometry: SurfaceGeometry | null =
    fitted && viewportSize && activeIndex >= 0
      ? {
          viewport: { ...viewportSize, left: 0, top: 0 },
          scene: { width: fitted.width, height: fitted.height },
          mockup: {
            x: fitted.mockups[activeIndex]!.x,
            y: fitted.mockups[activeIndex]!.y,
            cssPixelsPerSourcePixel: fitted.imageHeight / source.height,
          },
          documentToMockup: identity,
          camera,
        }
      : null;
  useImperativeHandle(revealPlacement, () => (transform, ensureVisible) => {
    if (compact) {
      if (navigation.hand) navigation.toggleHand();
      if (!ensureVisible) return;
    }
    if (!geometry || !toolbarGeometry) return;
    const box = bounds([transform]);
    const map = documentToClient(toolbarGeometry);
    const start = apply(map, { x: box.left, y: box.top });
    const end = apply(map, { x: box.right, y: box.bottom });
    const outsideX = end.x <= 0 || start.x >= geometry.width;
    const outsideY = end.y <= 0 || start.y >= geometry.height;
    if (!outsideX && !outsideY) return;
    onCamera(
      boundCamera(
        {
          ...camera,
          x: camera.x + (outsideX ? (geometry.width - start.x - end.x) / 2 : 0),
          y: camera.y + (outsideY ? (geometry.height - start.y - end.y) / 2 : 0),
        },
        geometry,
      ),
    );
  });
  const horizontal = !compact && (layout !== "split" || railSpace < 420);
  const contextToolbar = !navigation.activeHand && !editor.state.editingText && toolbarGeometry && (
    <ContextToolbar
      key={editor.state.selection[editor.state.activeSide].join(",")}
      editor={editor}
      geometry={toolbarGeometry}
      compactColumns={compact ? contextColumns : undefined}
      availableLength={horizontal ? canvasWidth : railSpace}
      locale={locale}
      copy={copy}
    />
  );
  const zoomOutput = (
    <output dir="ltr" aria-live="polite" aria-label={copy.workspace.zoom}>
      {Math.round(displayedZoom)}%
    </output>
  );
  const fitButton = (
    <button type="button" className="ds-fit" onClick={fit} aria-label={copy.workspace.fit}>
      <StudioIcon name="fit" />
      {compact && zoomOutput}
    </button>
  );
  const fullscreenButton = (
    <button
      id="ds-fullscreen"
      type="button"
      className="ds-fullscreen"
      onClick={onFocus}
      aria-label={focus ? copy.exitFullscreen : copy.fullscreen}
      aria-keyshortcuts={focus ? "Escape" : undefined}
      aria-pressed={focus}
    >
      <StudioIcon name={focus ? "exitFullscreen" : "fullscreen"} />
      <span>{focus ? copy.exitFullscreen : copy.fullscreen}</span>
    </button>
  );
  return (
    <section
      className="ds-canvas"
      data-model={model}
      data-smart={guides.smart}
      aria-label={copy.workspace.title}
      data-theme={theme}
      data-mobile={compact}
      data-context-columns={compact ? contextColumns : undefined}
      data-context-edge={compact ? undefined : horizontal ? "top" : "right"}
    >
      {!reviewing && (
        <PreviewMode
          controls={controls}
          editor={editor}
          side={editor.state.activeSide}
          guides={guides}
          hand={navigation.activeHand}
          onCanvasTap={onCanvasTap}
          locale={locale}
          copy={copy}
        />
      )}
      {gridHost &&
        createPortal(
          <div
            className="ds-position-grid"
            aria-hidden="true"
            data-visible={!model && guides.grid}
            style={
              {
                "--ds-grid-size": `${gridSpacing(zoom)}px`,
              } as CSSProperties
            }
          />,
          gridHost,
        )}
      {!compact && (
        <div className="ds-editing-rail">
          <div
            id="ds-command-bank"
            className="ds-command-bank"
            aria-label={copy.workspace.editTools}
            role="group"
          >
            {modeTools}
            {viewMenu}
            {hoodToggle}
            <div className="ds-guidance-tools" role="group" aria-label={copy.workspace.guidance}>
              <button
                type="button"
                className="ds-smart-toggle"
                aria-label={copy.workspace.smartAlignment}
                aria-description={copy.workspace.smartHint}
                data-tooltip={`${copy.workspace.smartAlignment} · ${copy.workspace.smartHint}`}
                aria-pressed={guides.smart}
                onClick={() => setGuide("smart", !guides.smart)}
              >
                <StudioIcon name="smartAlignment" />
                <span>{copy.workspace.smartAlignment}</span>
              </button>
            </div>
          </div>
          {options}
        </div>
      )}
      <div
        className="ds-stage"
        onPointerDownCapture={(event) => {
          if (event.target instanceof Element) {
            const surface = event.target.closest<HTMLElement>(".ds-editor-surface, .ds-viewport");
            if (surface) surface.dataset.pointerFocus = "true";
            tap.current =
              event.button === 0 &&
              event.isPrimary &&
              surface &&
              !event.target.closest(
                ".ds-transform-handle,[data-text-editing],input,textarea,[data-editor-toolbar]",
              )
                ? {
                    id: event.pointerId,
                    empty: !event.target.closest(
                      "button,input,textarea,select,a,[role=button],[data-editor-toolbar],.ds-selection-box,.ds-move-grip,.ds-object-hit",
                    ),
                    x: event.clientX,
                    y: event.clientY,
                    revision: editor.controller.getSnapshot().project.revision,
                  }
                : null;
          }
        }}
        onPointerMoveCapture={(event) => {
          const start = tap.current;
          if (
            start &&
            (event.pointerId !== start.id ||
              Math.hypot(event.clientX - start.x, event.clientY - start.y) >=
                (event.pointerType === "touch" ? 6 : 4))
          )
            tap.current = null;
        }}
        onPointerCancelCapture={() => {
          tap.current = null;
        }}
        onClick={(event) => {
          const start = tap.current;
          tap.current = null;
          // A click follows the surface and camera pointer-up handlers, so selection
          // and history have settled before a panel can resize the garment.
          if (
            start &&
            event.detail > 0 &&
            start.revision === editor.controller.getSnapshot().project.revision &&
            Math.hypot(event.clientX - start.x, event.clientY - start.y) < 6
          ) {
            if (start.empty && !navigation.activeHand)
              editor.controller.select(editor.state.activeSide, []);
            onCanvasTap?.();
          }
        }}
        onBlurCapture={(event) => {
          delete event.target.dataset.pointerFocus;
        }}
      >
        <div className="ds-studio-light" aria-hidden="true" />
        <div
          className="ds-viewport"
          tabIndex={-1}
          ref={viewport}
          role="region"
          aria-label={copy.workspace.preview}
          data-zoom={zoom}
          data-inspecting={zoom > 100}
          data-pan-x={camera.x}
          data-pan-y={camera.y}
          data-hand={navigation.activeHand}
          data-dragging={navigation.dragging}
          data-min-zoom={fitted?.minimum}
          data-max-zoom={fitted?.maximum}
        >
          <div
            className="ds-zoom-content"
            style={{
              width: fitted ? `${fitted.width}px` : "80%",
              height: fitted?.height,
              // Use the same fractional center as artworkViewport. WebKit
              // rounds a percentage transform reference box before scaling.
              transform: fitted
                ? `translate(${camera.x}px, ${camera.y}px) scale(${zoom / 100}) translate(${-fitted.width / 2}px, ${-fitted.height / 2}px)`
                : "translate(-50%, -50%)",
            }}
          >
            <Scene
              resizingColumns={resizingColumns}
              snapStep={snapping ? gridSpacing(zoom) : undefined}
              editor={editor}
              concealed={model || reviewing}
              interactive={!navigation.activeHand}
              view={workspace.view}
              variant={variant}
              viewport={viewportSize}
              captions={Boolean(captions)}
              focus={focus}
              compact={compact}
              camera={paintCamera}
              locale={locale}
              copy={copy}
            />
          </div>
          {toolbarGeometry && editor.state.rotationPreview && (
            <RotationReadout preview={editor.state.rotationPreview} geometry={toolbarGeometry} />
          )}
        </div>
      </div>
      {!model && contextToolbar}
      <div className="ds-canvas-bottom">
        <Playback controls={controls} locale={locale} />
        {compact && options}
        {compact ? (
          <div
            key="compact"
            className="ds-workspace-actions ds-mobile-commands"
            data-overflow={overflowHistory}
            role="toolbar"
            aria-label={copy.canvasTools}
          >
            <button
              className="ds-mode-toggle"
              type="button"
              aria-label={modeLabel}
              data-mode={navigation.hand ? "hand" : "select"}
              onClick={navigation.toggleHand}
            >
              <StudioIcon key={mode} name={navigation.hand ? "hand" : "selectPointer"} />
            </button>
            {!overflowHistory && history}
            {viewMenu}
            {hoodToggle}
            {fitButton}
            {fullscreenButton}
            <MobileMenu
              id="ds-tools-menu"
              align="end"
              label={copy.workspace.editTools}
              trigger={<StudioIcon name="workspaceTools" />}
              items={tools}
            />
          </div>
        ) : (
          <div className="ds-workspace-actions">
            {history}
            <div className="ds-camera-controls" role="group" aria-label={copy.cameraControls}>
              <div className="ds-zoom" dir="ltr">
                <button
                  type="button"
                  aria-label={copy.workspace.zoomOut}
                  disabled={model ? displayedZoom <= 60 : !fitted || zoom <= fitted.minimum}
                  onClick={() => changeZoom(displayedZoom - 25)}
                >
                  <StudioIcon name="minus" />
                </button>
                {zoomOutput}
                <button
                  type="button"
                  aria-label={copy.workspace.zoomIn}
                  disabled={model ? displayedZoom >= 600 : !fitted || zoom >= fitted.maximum}
                  onClick={() => changeZoom(displayedZoom + 25)}
                >
                  <StudioIcon name="plus" />
                </button>
              </div>
              {fitButton}
              {fullscreenButton}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

// Use layout offsets so FLIP transitions on the panel do not move the final
// anchor. Leave the existing rail slot in the grid to preserve the 2D camera.
function useDockedTools(compact: boolean, focus: boolean, side: DockSide, preset: Preset) {
  useLayoutEffect(() => {
    if (compact || focus) return;
    const bank = document.getElementById("ds-command-bank");
    const rail = bank?.parentElement,
      root = bank?.closest<HTMLElement>(".ds-layout");
    if (!rail || !bank || !root) return;
    function origin(node: HTMLElement) {
      let x = 0,
        y = 0;
      for (let el: HTMLElement | null = node; el; el = el.offsetParent as HTMLElement | null) {
        x += el.offsetLeft;
        y += el.offsetTop;
      }
      return { x, y };
    }
    const panels = Array.from(root.querySelectorAll<HTMLElement>(".ds-panel-host"));
    const bottom = root.querySelector<HTMLElement>(".ds-canvas-bottom")!;
    function clear() {
      rail!.style.removeProperty("translate");
      rail!.style.removeProperty("--dock-height");
      delete rail!.dataset.docked;
    }
    function place() {
      const narrow = panels.filter((p) => p.dataset.rail === "true" && p.offsetWidth);
      const anchor = narrow.find((p) => p.dataset.side === side) ?? narrow[0];
      if (!anchor) {
        clear();
        return;
      }
      const left = origin(anchor).x;
      const top =
        Math.max(
          ...narrow.filter((p) => origin(p).x === left).map((p) => origin(p).y + p.offsetHeight),
        ) + 10;
      const loc = origin(rail!);
      const available = origin(bottom).y - top - 6;
      if (available < 48) {
        clear();
        return;
      }
      rail!.dataset.docked = "true";
      rail!.style.setProperty("--dock-height", available + "px");
      rail!.style.translate =
        left - loc.x + (anchor.offsetWidth - rail!.offsetWidth) / 2 + "px " + (top - loc.y) + "px";
    }
    const observer = new ResizeObserver(place);
    for (const node of [...panels, rail, bank, root, bottom]) observer.observe(node);
    place();
    return () => {
      observer.disconnect();
      clear();
    };
  }, [compact, focus, side, preset]);
}
