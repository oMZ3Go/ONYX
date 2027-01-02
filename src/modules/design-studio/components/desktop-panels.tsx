import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { direction } from "@/i18n/config";
import {
  desktopPanels,
  dockWidths,
  panelSide,
  stackHeights,
  type DesktopLayout,
  type DesktopPanel,
  type UpdateLayout,
} from "../desktop-layout";
import type { EditorController } from "../editor/controller";
import type { LocalizedStudioProps } from "../types";
import { fitViewport } from "../viewport";
import { StudioIcon } from "./studio-icon";
import { ResizeSeparator } from "./panel-resize-handle";

interface Pane {
  title: string;
  icon: ReactNode;
  back?: () => void;
  content: ReactNode;
  footer?: ReactNode;
  scrollKey?: string;
}

interface Props extends LocalizedStudioProps {
  controller: EditorController;
  layout: DesktopLayout;
  onChange: UpdateLayout;
  onResizing: (dragging: boolean) => void;
  onPreview: (layout: DesktopLayout | null) => void;
  library: Pane;
  layers: Pane;
  width: number;
  height: number;
}

function panelDuration(node: HTMLElement) {
  const page = node.closest<HTMLElement>(".ds-page");
  if (
    !page ||
    page.dataset.resizing === "true" ||
    page.dataset.focus === "true" ||
    page.dataset.performance === "low" ||
    matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)").matches
  )
    return 0;
  return page.dataset.performance === "high" ? 250 : 180;
}

/** Move only composited layers after a single grid change. The viewport is the
 * common parent of the garment, artwork and handles so they cannot diverge. */
function usePanelMotion(layout: DesktopLayout, width: number, height: number) {
  const docks = useRef<HTMLDivElement>(null);
  const last = useRef<{
    width: number;
    height: number;
    boxes: DOMRect[];
    viewport: DOMRect;
  } | null>(null);
  useLayoutEffect(() => {
    const root = docks.current!;
    const viewport = root.parentElement?.querySelector<HTMLElement>(".ds-viewport");
    if (!viewport) return;
    const panels = Array.from(root.querySelectorAll<HTMLElement>("[data-panel]"));
    const current = {
      width,
      height,
      boxes: panels.map((node) => node.getBoundingClientRect()),
      viewport: viewport.getBoundingClientRect(),
    };
    const prior = last.current;
    last.current = current;
    const duration = panelDuration(root);
    if (
      !prior ||
      !duration ||
      prior.width !== width ||
      prior.height !== height ||
      !prior.viewport.width ||
      !current.viewport.width
    )
      return;
    const animations: Animation[] = [];
    const motion = { duration, easing: "cubic-bezier(.22,1,.36,1)" };
    const old = prior.viewport,
      next = current.viewport;
    const dx = old.left - next.left + (old.width - next.width) / 2;
    const dy = old.top - next.top + (old.height - next.height) / 2;
    if (dx || dy || old.width !== next.width) {
      const images = Array.from(
        viewport.querySelectorAll<HTMLImageElement>(".ds-garments .ds-garment-image > img"),
        (image) => ({
          width: Number(image.getAttribute("width")),
          height: Number(image.getAttribute("height")),
        }),
      );
      const fit = (rect: DOMRect) => fitViewport(rect.width, rect.height, images).imageHeight;
      const ratio =
        viewport.dataset.zoom === "100" &&
        images.length &&
        images.every((img) => img.width && img.height)
          ? fit(old) / fit(next)
          : 1;
      animations.push(
        viewport.animate(
          [{ transform: `translate(${dx}px,${dy}px) scale(${ratio})` }, { transform: "none" }],
          motion,
        ),
      );
    }
    panels.forEach((node, i) => {
      const from = prior.boxes[i]!,
        to = current.boxes[i]!;
      const x = from.left - to.left,
        y = from.top - to.top;
      if (!x && !y && from.width === to.width && from.height === to.height) return;
      // Use the near edge for a long switch across the garment.
      const travel = (v: number) => Math.sign(v) * Math.min(Math.abs(v), 44);
      const inset =
        from.height < to.height && !y ? Math.min(92, 100 - (100 * from.height) / to.height) : 0;
      animations.push(
        node.animate(
          [
            {
              opacity: 0.5,
              transform: `translate(${travel(x)}px,${travel(y)}px)`,
              clipPath: `inset(0 0 ${inset}% round 12px)`,
            },
            { opacity: 1, transform: "none", clipPath: "inset(0 round 12px)" },
          ],
          motion,
        ),
      );
    });
    if (!animations.length) return;
    const stop = () => animations.forEach((animation) => animation.cancel());
    const main = root.parentElement!;
    main.addEventListener("pointerdown", stop, true);
    main.addEventListener("wheel", stop, { capture: true, passive: true });
    main.addEventListener("keydown", stop, true);
    return () => {
      stop();
      main.removeEventListener("pointerdown", stop, true);
      main.removeEventListener("wheel", stop, true);
      main.removeEventListener("keydown", stop, true);
    };
  }, [layout, width, height]);
  return docks;
}

function Panel({
  controller,
  id,
  pane,
  layout,
  onChange,
  locale,
  copy,
  width,
  handle,
}: Pick<Props, "controller" | "layout" | "onChange" | "locale" | "copy"> & {
  id: DesktopPanel;
  pane: Pane;
  width: number;
  handle: ReactNode;
}) {
  const panel = id === "layers" ? "inspector" : "library";
  const collapsed = layout.collapsed[id];
  const body = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const positions = useRef(new Map<string, number>());
  const key = pane.scrollKey ?? pane.title;
  const previous = useRef(key);
  const entering = useRef<Animation | null>(null);
  const side = panelSide(layout, id);
  const first = layout.first === id;
  const stacked = layout.preset === "stacked";
  const narrow = width === 44;
  const toggleLabel = (collapsed ? copy.expandPanel : copy.collapsePanel) + " · " + pane.title;
  useLayoutEffect(() => {
    positions.current.clear();
    body.current!.scrollTop = 0;
  }, [controller]);
  useLayoutEffect(() => {
    const root = body.current!;
    const prior = previous.current;
    previous.current = key;
    if (prior === key) return;
    root.scrollTop = positions.current.get(key) ?? 0;
    entering.current?.cancel();
    const duration = panelDuration(root);
    if (duration) {
      const offset = (pane.back ? 1 : -1) * (side === "left" ? -1 : 1) * 12;
      entering.current = root.animate(
        [
          { opacity: 0.54, transform: `translateX(${offset}px)` },
          { opacity: 1, transform: "none" },
        ],
        { duration, easing: "cubic-bezier(.22,1,.36,1)" },
      );
    }
    if (id === "library") {
      const trigger = document.getElementById("ds-tool-" + prior);
      (back.current ?? trigger)?.focus({ preventScroll: true });
    }
  }, [key, id, side, pane.back]);
  return (
    <aside
      className={`ds-panel-host ds-${panel}-host`}
      dir={direction(locale)}
      data-panel={id}
      data-side={side}
      data-first={first}
      data-collapsed={collapsed}
      data-rail={narrow}
      style={{ width }}
      aria-label={pane.title}
    >
      <header className="ds-panel-heading">
        {!collapsed && pane.back && (
          <button
            className="ds-panel-back"
            ref={back}
            type="button"
            aria-label={locale === "ar" ? "رجوع" : "Back"}
            onClick={pane.back}
          >
            <StudioIcon name="chevron" />
          </button>
        )}
        {!narrow && (
          <h2>
            {pane.icon}
            <span data-tooltip={pane.title}>{pane.title}</span>
          </h2>
        )}
        <button
          id={`ds-desktop-${panel}`}
          className="ds-pane-toggle"
          type="button"
          aria-label={toggleLabel}
          data-tooltip={toggleLabel}
          aria-expanded={!collapsed}
          aria-controls={`ds-${panel}-panel`}
          onClick={() =>
            onChange((current) => ({
              ...current,
              collapsed: { ...current.collapsed, [id]: !current.collapsed[id] },
            }))
          }
        >
          {narrow ? (
            pane.icon
          ) : (
            <StudioIcon
              name="chevron"
              style={{
                transform: `rotate(${stacked ? (first !== collapsed ? -90 : 90) : side === "left" ? 180 : 0}deg)`,
              }}
            />
          )}
        </button>
      </header>
      <div
        id={`ds-${panel}-panel`}
        className="ds-panel-body"
        ref={body}
        inert={collapsed}
        aria-hidden={collapsed}
        onScroll={(event) => {
          if (collapsed) return;
          const map = positions.current;
          if (map.size >= 32 && !map.has(key)) map.delete(map.keys().next().value!);
          map.set(key, event.currentTarget.scrollTop);
        }}
      >
        {pane.content}
      </div>
      {!collapsed && pane.footer}
      {handle}
    </aside>
  );
}

/** Only the grid tracks move. Switching preset or reversing order never remounts drafts. */
export function DesktopPanels(props: Props) {
  const { layout, width, height, copy, locale, onChange, onResizing } = props;
  const stacked = layout.preset === "stacked";
  const docks = usePanelMotion(layout, width, height);
  const [preview, setPreview] = useState<number | null>(null);
  const live = preview === null ? layout : { ...layout, split: preview };
  const widths = dockWidths(layout, width);
  const { minimum, available, start } = stackHeights(live, height);
  const open = !layout.collapsed.layers && !layout.collapsed.library;
  const closed = layout.collapsed.layers && layout.collapsed.library;
  const fraction = (pixels: number) =>
    layout.first === "library" ? pixels / available : 1 - pixels / available;
  const percent = (pixels: number) => Math.round((pixels * 100) / (available || 1));
  function resizer(id: DesktopPanel) {
    if (stacked ? closed : layout.collapsed[id]) return null;
    const field = id === "library" ? "library" : "inspector";
    const side = panelSide(layout, id);
    const patch = (value: number) =>
      stacked
        ? { stackWidth: Math.round(value) }
        : { widths: { ...layout.widths, [id]: Math.round(value) } };
    return (
      <ResizeSeparator
        className="ds-panel-resizer"
        orientation="vertical"
        controls={stacked ? "ds-library-panel ds-inspector-panel" : `ds-${field}-panel`}
        label={
          stacked
            ? locale === "ar"
              ? "تغيير عرض اللوحتين"
              : "Resize both panels"
            : id === "library"
              ? copy.resizeLibrary
              : copy.resizeInspector
        }
        value={widths[id]}
        minimum={260}
        maximum={widths.maximum[id]}
        sign={side === "left" ? 1 : -1}
        preview={(value) => props.onPreview(value === null ? null : { ...layout, ...patch(value) })}
        commit={(value) => onChange((current) => ({ ...current, ...patch(value) }))}
        onDragging={onResizing}
      />
    );
  }
  return (
    <div
      className="ds-docks"
      ref={docks}
      data-preset={layout.preset}
      data-edge={layout.side}
      style={
        stacked
          ? {
              gridTemplateRows: closed
                ? "44px 8px 44px"
                : `minmax(0,${start}fr) 12px minmax(0,${available - start}fr)`,
            }
          : undefined
      }
    >
      {desktopPanels.map((id) => (
        <Panel
          key={id}
          controller={props.controller}
          id={id}
          pane={props[id]}
          copy={copy}
          locale={locale}
          layout={layout}
          width={widths[id]}
          onChange={onChange}
          handle={!stacked && resizer(id)}
        />
      ))}
      {stacked && resizer("library")}
      {stacked && open && available > 0 && (
        <ResizeSeparator
          className="ds-inspector-divider"
          orientation="horizontal"
          label={copy.resizeSplit}
          controls="ds-library-panel ds-inspector-panel"
          value={start}
          minimum={minimum}
          maximum={available - minimum}
          ariaValues={{
            "aria-valuemin": percent(minimum),
            "aria-valuemax": percent(available - minimum),
            "aria-valuenow": percent(start),
          }}
          preview={(value) => setPreview(value === null ? null : fraction(value))}
          commit={(value) => onChange((current) => ({ ...current, split: fraction(value) }))}
        />
      )}
    </div>
  );
}
