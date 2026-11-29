import { createPortal } from "react-dom";
import { GarmentScene } from "./garment-scene";
import type { Editor } from "../editor/use-editor";
import { ContextToolbar } from "../editor/context-toolbar";
import { apply, documentToClient, identity, type SurfaceGeometry } from "../editor/coordinates";
import { bounds } from "../editor/controller";
import { needsViewportPaint } from "../editor/paint-extent";
import type { Transform } from "../editor/document";
import { boundCamera, initialCamera, zoomAt, type Camera } from "../camera";
import { useCameraNavigation } from "../use-camera-navigation";
import { useStudioGuides } from "../use-studio-guides";
import { gridSpacing } from "../grid";
import "./studio-guides.css";
import {
  memo,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";
import { Icon } from "@/components/icon";
import { StudioIcon } from "./studio-icon";
import { WorkspaceTooltips } from "./workspace-tooltips";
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
  gridHost: HTMLElement | null;
  editor: Editor;
  resizingColumns: boolean;
  variant: AvailableVariant;
  workspace: WorkspaceState;
  theme: WorkspaceTheme;
  onView: (view: ViewMode) => void;
  camera: Camera;
  onCamera: (camera: Camera) => void;
  revealPlacement: Ref<(transform: Transform) => void>;
  focus: boolean;
  onFocus: () => void;
  tools: ReactNode;
  compact: boolean;
}
export function Workspace({
  gridHost,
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
  tools,
  compact,
}: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const [guides, setGuide] = useStudioGuides();
  const [condensedTools, setCondensedTools] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [compactNavigation, setCompactNavigation] = useState(false);
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [shortControls, setShortControls] = useState(false);
  const [compactViews, setCompactViews] = useState(false);
  const [viewsOpen, setViewsOpen] = useState(false);
  const editingMenu = useRef<HTMLDivElement>(null);
  const viewMenu = useRef<HTMLDivElement>(null);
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
      const short = compact && canvas.clientWidth <= 650 && canvas.clientHeight < 248;
      setShortControls(short);
      setCompactNavigation(canvas.clientWidth < 300 || (short && canvas.clientHeight < 138));
      setCompactViews(short && canvas.clientHeight < 138);
      setCondensedTools((compact && canvas.clientWidth < 700) || canvas.clientHeight < 315);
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
  }, [compact, focus]);
  const sides = workspace.view === "both" ? (["front", "back"] as const) : [workspace.view];
  const captions =
    !focus && !(compact && viewportSize && viewportSize.width < 700 && workspace.panel);
  const stacked = Boolean(
    focus && viewportSize && viewportSize.height > viewportSize.width && sides.length > 1,
  );
  const fitted = viewportSize
    ? fitViewport(
        viewportSize.width,
        viewportSize.height,
        sides.map((side) => variant.mockups[side]),
        { captions, stacked, focus },
      )
    : null;
  const geometry =
    fitted && viewportSize
      ? {
          ...viewportSize,
          contentWidth: fitted.width,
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
    editor.controller.cancel,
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
  const compactCamera = useMemo(() => ({ ...initialCamera, zoom }), [zoom]);
  const paintCamera = sides.some((side) =>
    needsViewportPaint(
      editor.state.project.sides[side],
      side === editor.state.activeSide ? editor.state.transient : undefined,
    ),
  )
    ? camera
    : compactCamera;
  const changeZoom = (value: number) => {
    if (geometry) onCamera(zoomAt(camera, value, { x: 0, y: 0 }, geometry));
  };
  const fit = () => onCamera(initialCamera);
  const clipToggle = (
    <button
      type="button"
      className="ds-clip-toggle"
      aria-label={copy.editor.clip}
      data-tooltip={`${copy.editor.clip} · ${copy.editor.clipHint}`}
      aria-pressed={editor.state.clipGarment}
      onClick={() => editor.controller.setClip(!editor.state.clipGarment)}
    >
      <StudioIcon name="clip" />
      <span>{copy.editor.clip}</span>
    </button>
  );
  const history = (
    <div className="ds-history" role="group" aria-label={copy.workspace.history}>
      <button
        type="button"
        disabled={!editor.state.undoCount}
        onClick={() => editor.controller.history("undo")}
        aria-label={copy.workspace.undo}
        aria-keyshortcuts="Control+Z Meta+Z"
        aria-describedby="ds-editing-note"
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
        aria-describedby="ds-editing-note"
      >
        <StudioIcon name="redo" />
        <span>{copy.workspace.redo}</span>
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
  useImperativeHandle(revealPlacement, () => (transform) => {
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
  return (
    <section
      className="ds-canvas"
      aria-label={copy.workspace.title}
      data-theme={theme}
      data-short-controls={shortControls}
      data-compact-editing={condensedTools}
    >
      <WorkspaceTooltips />
      {gridHost &&
        createPortal(
          <div
            className="ds-position-grid"
            aria-hidden="true"
            data-visible={guides.grid}
            style={
              {
                "--ds-grid-size": `${gridSpacing(zoom)}px`,
              } as CSSProperties
            }
          />,
          gridHost,
        )}
      <div className="ds-editing-rail">
        {condensedTools && (
          <button
            type="button"
            className="ds-tools-trigger"
            popoverTarget="ds-command-bank"
            aria-controls="ds-command-bank"
            aria-expanded={toolsOpen}
            aria-label={copy.workspace.editTools}
          >
            <StudioIcon name={navigation.hand ? "hand" : "workspaceTools"} />
            <span>{copy.workspace.editTools}</span>
          </button>
        )}
        <div
          id="ds-command-bank"
          ref={editingMenu}
          className="ds-command-bank"
          popover={condensedTools ? "auto" : undefined}
          onToggle={(event) => setToolsOpen(event.newState === "open")}
          aria-label={copy.workspace.editTools}
          role="group"
        >
          <div className="ds-canvas-tools" role="group" aria-label={copy.canvasTools}>
            <button
              type="button"
              className="ds-select-tool"
              aria-label={copy.editor.select}
              aria-pressed={!navigation.hand}
              onClick={() => {
                if (navigation.hand) navigation.toggleHand();
                if (condensedTools) editingMenu.current?.hidePopover();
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
                if (condensedTools) editingMenu.current?.hidePopover();
              }}
              data-tooltip={`${copy.hand} · ${copy.handHint}`}
            >
              <StudioIcon name="hand" />
              <span>{copy.hand}</span>
            </button>
          </div>
          <div className="ds-guidance-tools" role="group" aria-label={copy.workspace.guidance}>
            <div className="ds-grid-tools" data-grid={guides.grid}>
              {guides.grid && (
                <button
                  type="button"
                  className="ds-snap-toggle"
                  aria-label={copy.workspace.snap}
                  aria-description={copy.workspace.snapHint}
                  data-tooltip={`${copy.workspace.snap} · ${copy.workspace.snapHint}`}
                  aria-pressed={guides.snap}
                  onClick={() => setGuide("snap", !guides.snap)}
                >
                  <StudioIcon name="magnet" />
                  <span>{copy.workspace.snap}</span>
                </button>
              )}
            </div>
            <button
              type="button"
              className="ds-smart-toggle"
              aria-label={copy.workspace.smartAlignment}
              aria-description={copy.workspace.smartHint}
              data-tooltip={copy.workspace.smartHint}
              aria-pressed={guides.smart}
              onClick={() => setGuide("smart", !guides.smart)}
            >
              <StudioIcon name="smartAlignment" />
              <span>{copy.workspace.smartAlignment}</span>
            </button>
          </div>
          <div className="ds-garment-tools" role="group" aria-label={copy.workspace.preview}>
            {clipToggle}
            <button
              type="button"
              className="ds-outline-toggle"
              aria-label={copy.seams.outline}
              aria-pressed={guides.outline}
              onClick={() => setGuide("outline", !guides.outline)}
            >
              <StudioIcon name="garmentOutline" />
              <span>{copy.seams.outline}</span>
            </button>
          </div>
        </div>
      </div>
      <div className="ds-canvas-controls">
        {compactViews && (
          <button
            type="button"
            className="ds-view-trigger"
            popoverTarget="ds-view-menu"
            aria-controls="ds-view-menu"
            aria-expanded={viewsOpen}
            aria-label={copy.workspace.view + " · " + copy.workspace[workspace.view]}
          >
            <StudioIcon name={workspace.view} />
          </button>
        )}
        <div
          id="ds-view-menu"
          ref={viewMenu}
          className="ds-view-control"
          popover={compactViews ? "auto" : undefined}
          onToggle={(event) => setViewsOpen(event.newState === "open")}
          role="group"
          aria-label={copy.workspace.view}
          data-view={workspace.view}
          style={
            {
              "--ds-view-index": ["front", "back", "both"].indexOf(workspace.view),
            } as CSSProperties
          }
        >
          <span className="ds-view-indicator" aria-hidden="true" />
          {(["front", "back", "both"] as const).map((view) => (
            <button
              key={view}
              type="button"
              aria-label={copy.workspace[view]}
              aria-pressed={workspace.view === view}
              onClick={() => {
                onView(view);
                if (compactViews) viewMenu.current?.hidePopover();
              }}
            >
              <StudioIcon name={view} data-view-icon={view} />
            </button>
          ))}
        </div>
      </div>
      <div
        className="ds-stage"
        onPointerDownCapture={(event) => {
          if (event.target instanceof Element) {
            const surface = event.target.closest<HTMLElement>(".ds-editor-surface, .ds-viewport");
            if (surface) surface.dataset.pointerFocus = "true";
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
          onClick={(event) => {
            if (event.target === event.currentTarget && !navigation.activeHand)
              editor.controller.select(editor.state.activeSide, []);
            if (event.target instanceof HTMLImageElement && !navigation.activeHand) {
              const side = event.target.closest<HTMLElement>(".ds-garment")?.dataset.side;
              if (side === "front" || side === "back") editor.controller.select(side, []);
            }
          }}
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
              transform: `translate(calc(-50% + ${camera.x}px), calc(-50% + ${camera.y}px)) scale(${zoom / 100})`,
            }}
          >
            <Scene
              resizingColumns={resizingColumns}
              snapStep={snapping ? gridSpacing(zoom) : undefined}
              editor={editor}
              interactive={!navigation.activeHand}
              view={workspace.view}
              variant={variant}
              viewport={viewportSize}
              captions={Boolean(captions)}
              focus={focus}
              camera={paintCamera}
              locale={locale}
              copy={copy}
            />
          </div>
          {!navigation.activeHand && toolbarGeometry && (
            <ContextToolbar
              key={editor.state.selection[editor.state.activeSide].join(",")}
              editor={editor}
              geometry={toolbarGeometry}
              locale={locale}
              copy={copy}
            />
          )}
        </div>
      </div>
      <div className="ds-canvas-bottom">
        {tools}
        <div className="ds-workspace-actions" data-condensed={compactNavigation}>
          {compactNavigation && (
            <button
              type="button"
              className="ds-navigation-trigger"
              popoverTarget="ds-navigation-bank"
              aria-controls="ds-navigation-bank"
              aria-expanded={navigationOpen}
              aria-label={copy.workspace.navigationTools}
            >
              <StudioIcon name="undo" />
            </button>
          )}
          <div
            id="ds-navigation-bank"
            className="ds-navigation-bank"
            popover={compactNavigation ? "auto" : undefined}
            onToggle={(event) => setNavigationOpen(event.newState === "open")}
          >
            {history}
            <button
              type="button"
              className="ds-grid-toggle"
              aria-label={copy.workspace.grid}
              aria-pressed={guides.grid}
              onClick={() => setGuide("grid", !guides.grid)}
            >
              <Icon name="grid" />
              <span>{copy.workspace.grid}</span>
            </button>
          </div>
          <div className="ds-camera-controls" role="group" aria-label={copy.cameraControls}>
            <div className="ds-zoom" dir="ltr">
              <button
                type="button"
                aria-label={copy.workspace.zoomOut}
                disabled={!fitted || zoom <= fitted.minimum}
                onClick={() => changeZoom(zoom - 25)}
              >
                <StudioIcon name="minus" />
              </button>
              <button
                type="button"
                aria-label={copy.workspace.zoomIn}
                disabled={!fitted || zoom >= fitted.maximum}
                onClick={() => changeZoom(zoom + 25)}
              >
                <StudioIcon name="plus" />
              </button>
              <button
                type="button"
                className="ds-fit"
                onClick={fit}
                aria-label={copy.workspace.fit}
              >
                <StudioIcon name="fit" />
                <output aria-live="polite" aria-label={copy.workspace.zoom}>
                  {Math.round(zoom)}%
                </output>
              </button>
            </div>
            <button
              id="ds-fullscreen"
              type="button"
              className="ds-fullscreen"
              onClick={onFocus}
              aria-label={focus ? copy.exitFullscreen : copy.fullscreen}
              aria-keyshortcuts={focus ? "Escape" : undefined}
              aria-pressed={focus}
            >
              {focus ? <Icon name="close" /> : <StudioIcon name="fullscreen" />}
              <span>{focus ? copy.exitFullscreen : copy.fullscreen}</span>
            </button>
          </div>
        </div>
      </div>
      <p className="ds-workspace-note" id="ds-editing-note">
        {copy.editor.previewNote}
      </p>
    </section>
  );
}
