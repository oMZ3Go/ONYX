import { isHood } from "./hood-view";
import { fullyClippedFrame } from "./decoration-surface";
import { destination } from "../rabbit/guide";
import { wrapToolsAvailable } from "./availability";
import { rasterLayer } from "./raster-source";
import { getImageProps } from "next/image";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { Icon } from "@/components/icon";
import { StudioIcon } from "../components/studio-icon";
import { EditedThumbnail } from "../components/image-editor";
import { garmentPartCopy } from "../components/garment-part-copy";
import { logicalRegion, vectorRegistration } from "./garment-parts";
import type { LocalizedStudioProps, Side } from "../types";
import { SideTarget } from "../components/side-target";
import { VectorPreview } from "./vector-preview";
import { vectorName } from "./vector-catalog";
import { LinkedLayers } from "./seam-controls";
import { seamScene } from "./seam-mapping";
import type { Editor } from "./use-editor";

interface Drag {
  list: HTMLOListElement;
  id: string;
  side: Side;
  revision: number;
  pointer: number;
  startedAt: number;
  startY: number;
  touch: boolean;
  width: number;
  x: number;
  y: number;
  handle: HTMLButtonElement;
  scope: MutationObserver;
  scroller: HTMLElement | null;
  moving: boolean;
}

function scrollOwner(list: HTMLElement) {
  for (let el = list.parentElement; el && el !== document.body; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) {
      return el;
    }
  }
  return null;
}
function interactive(handle: HTMLElement) {
  return (
    handle.getClientRects().length > 0 &&
    !handle.closest("[inert], [hidden], [aria-hidden='true']") &&
    getComputedStyle(handle).visibility === "visible"
  );
}

function insertion(drag: Drag) {
  const root = drag.list.closest(".ds-editor-layers");
  const hit = document.elementFromPoint(drag.x, drag.y);
  if (!root || !hit || !(root.closest(".ds-layers") ?? root).contains(hit)) return null;
  let dest = hit.closest<HTMLDetailsElement>(".ds-back-group");
  const groups = root.querySelectorAll<HTMLDetailsElement>(".ds-back-group");
  if (!dest && groups.length) {
    dest =
      Array.from(groups).find((group) => drag.y < group.getBoundingClientRect().bottom) ??
      groups[groups.length - 1]!;
  }
  const hood = dest?.dataset.group === "hood";
  const list = dest ? dest.querySelector("ol") : drag.list;
  const rows = list
    ? Array.from(list.children).filter((row) => row !== drag.handle.closest("li"))
    : [];
  let index = rows.length;
  if (dest && !dest.open) index = 0;
  else
    for (const [i, row] of rows.entries()) {
      const box = row.getBoundingClientRect();
      if (drag.y < box.top + box.height / 2) {
        index = i;
        break;
      }
    }
  return { hood, index };
}

function positionPreview(node: HTMLElement, active: Drag) {
  const width = Math.min(active.width, 210, window.innerWidth - 16);
  const left = Math.max(8, Math.min(active.x - width / 2, window.innerWidth - width - 8));
  const offset = active.touch ? 94 : 62;
  const top = active.y >= offset + 8 ? active.y - offset : active.y + offset - 46;
  node.style.width = width + "px";
  node.style.transform = `translate3d(${left}px, ${top}px, 0)`;
}

export function LayerControls({
  editor,
  locale,
  copy,
  onInspect,
}: {
  editor: Editor;
  onInspect?: () => void;
} & LocalizedStudioProps) {
  const { state, controller } = editor;
  const side = state.activeSide;
  const doc = state.project.sides[side];
  // Konva paints the canonical order from bottom to top. The list reads topmost first.
  const rows = [...doc.layerOrder].reverse();
  const { incoming } = seamScene(state.project, side, state.transient);

  const preview = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const scrollFrame = useRef(0);
  const [marker, setMarker] = useState<{ id: string; index: number | null; hood?: boolean } | null>(
    null,
  );
  const [status, setStatus] = useState("");
  const endDrag = () => {
    const active = drag.current;
    if (!active) return;
    drag.current = null;
    active.scope.disconnect();
    cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = 0;
    if (active.handle.hasPointerCapture(active.pointer))
      active.handle.releasePointerCapture(active.pointer);
    setMarker(null);
  };
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !drag.current) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      endDrag();
    };
    const hide = () => {
      if (document.hidden) endDrag();
    };
    const takeover = (event: globalThis.PointerEvent) => {
      if (drag.current && event.pointerId !== drag.current.pointer) endDrag();
    };
    window.addEventListener("blur", endDrag);
    window.addEventListener("pointerdown", takeover, true);
    window.addEventListener("keydown", escape, true);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("blur", endDrag);
      window.removeEventListener("pointerdown", takeover, true);
      window.removeEventListener("keydown", escape, true);
      document.removeEventListener("visibilitychange", hide);
      endDrag();
    };
  }, [side, state.view, state.project.revision]);

  // A manual top-layer popover can follow the pointer outside a clipped
  // scroller, including inside the native mobile dialog, without capturing input.
  useLayoutEffect(() => {
    const node = preview.current;
    if (!node || !drag.current) return;
    positionPreview(node, drag.current);
    node.showPopover();
    return () => node.hidePopover();
  }, [marker?.id]);

  const track = (active: Drag) => {
    scrollFrame.current = 0;
    if (drag.current !== active) return;
    const dest = insertion(active);
    const index = dest?.index ?? null;
    const el = active.scroller;
    let step = 0;
    if (el && index !== null) {
      const { top, bottom } = el.getBoundingClientRect();
      const edge = Math.min(32, el.clientHeight / 4);
      const delta = active.y < top + edge ? -8 : active.y > bottom - edge ? 8 : 0;
      const remaining = el.scrollHeight - el.clientHeight - el.scrollTop;
      step = Math.max(-el.scrollTop, Math.min(delta, remaining));
    }
    if (preview.current) positionPreview(preview.current, active);
    setMarker((old) =>
      old?.id === active.id && old.index === index && old.hood === dest?.hood
        ? old
        : { id: active.id, index, hood: dest?.hood },
    );
    if (el && Math.abs(step) >= 0.5) {
      el.scrollBy({ top: step, behavior: "instant" });
      scrollFrame.current = requestAnimationFrame(() => track(active));
    }
  };
  const start = (event: PointerEvent<HTMLButtonElement>, id: string) => {
    const list = event.currentTarget.closest("ol");
    if (event.button !== 0 || !event.isPrimary || drag.current || !list) return;
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    const handle = event.currentTarget;
    // The responsive inspector can stay mounted while its sheet closes, collapses
    // or is suspended by fullscreen. A cancelled grip cannot resume on reopening.
    const scope = new MutationObserver(() => {
      if (drag.current?.handle === handle && !interactive(handle)) endDrag();
    });
    for (let el = handle.parentElement; el && el !== document.body; el = el.parentElement) {
      scope.observe(el, {
        attributes: true,
        attributeFilter: ["inert", "hidden", "aria-hidden", "open", "data-tab", "data-focus"],
      });
    }
    drag.current = {
      id,
      side,
      revision: state.project.revision,
      pointer: event.pointerId,
      list,
      touch: event.pointerType === "touch",
      width: list.clientWidth,
      startedAt: event.timeStamp,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      handle: event.currentTarget,
      scope,
      scroller: scrollOwner(list),
      moving: false,
    };
  };
  const activeDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const active = drag.current;
    return active &&
      active.handle === event.currentTarget &&
      active.pointer === event.pointerId &&
      event.timeStamp >= active.startedAt
      ? active
      : null;
  };
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const active = activeDrag(event);
    if (!active || (!active.moving && Math.abs(event.clientY - active.startY) < 4)) return;
    active.moving = true;
    active.x = event.clientX;
    active.y = event.clientY;
    if (!scrollFrame.current) scrollFrame.current = requestAnimationFrame(() => track(active));
  };
  const announce = (id: string) => {
    const stack = controller.getSnapshot().project.sides[side].layerOrder;
    setStatus(
      `${copy.layers.moved}. ${copy.layers.position} ${(stack.length - stack.indexOf(id)).toLocaleString(locale)} / ${stack.length.toLocaleString(locale)}`,
    );
  };
  const finish = (event: PointerEvent<HTMLButtonElement>) => {
    const active = activeDrag(event);
    if (!active) return;
    active.x = event.clientX;
    active.y = event.clientY;
    const dest = active.moving && interactive(active.handle) ? insertion(active) : null;
    endDrag();
    if (
      dest &&
      controller.insertLayer(active.side, active.id, dest.hood, dest.index, active.revision)
    ) {
      announce(active.id);
      if (grouped) {
        const panel = active.list.closest(".ds-editor-layers");
        const group = panel?.querySelector<HTMLDetailsElement>(
          '[data-group="' + (dest.hood ? "hood" : "body") + '"]',
        );
        if (group) group.open = true;
      }
    }
  };
  const handleEvents = (id: string) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => start(event, id),
    onPointerMove: move,
    onPointerUp: finish,
    onPointerCancel: (event: PointerEvent<HTMLButtonElement>) => {
      if (activeDrag(event)) endDrag();
    },
    onBlur: (event: React.FocusEvent<HTMLButtonElement>) => {
      if (drag.current?.handle === event.currentTarget) endDrag();
    },
    onLostPointerCapture: (event: PointerEvent<HTMLButtonElement>) => {
      if (activeDrag(event) && !event.currentTarget.hasPointerCapture(event.pointerId)) endDrag();
    },
  });
  const grouped = side === "back" && state.project.garment.registration === vectorRegistration;
  const reveal = (ids: readonly string[]) => {
    if (!grouped) return;
    const items = ids.map((id) => doc.objectsById[id]!).filter((o) => o.visible && !o.locked);
    const hood = items.some((o) => isHood(o.garmentPart));
    const under = items.some(
      (o) =>
        (o.garmentPart === "torso" || o.garmentPart === "torso-full") &&
        !fullyClippedFrame(side, o.transform, true, "hood") &&
        !fullyClippedFrame(side, o.transform, true, o.garmentPart, true),
    );
    if (hood && (state.hoodView === "hidden" || under)) controller.setHoodView("natural");
    else if (under && state.hoodView === "natural") controller.setHoodView("hidden");
  };
  const selectLayer = (side: Side, ids: string[], add: boolean) => {
    controller.select(side, ids, add);
    reveal(controller.getSnapshot().selection[side]);
  };
  const inspect = () => {
    reveal(state.selection[side]);
    onInspect?.();
    requestAnimationFrame(() => {
      if (document.activeElement === document.body)
        document.querySelector<HTMLElement>(".ds-element-summary")?.focus({ preventScroll: true });
    });
  };
  const focused =
    state.selection[side].length === 1 ? doc.objectsById[state.selection[side][0]!] : undefined;
  const targetHood = !isHood(focused?.garmentPart);
  const title = locale === "ar" ? "خصائص العنصر" : "Element properties";
  const moveLabel =
    locale === "ar"
      ? targetHood
        ? "نقل إلى الطاقية"
        : "نقل إلى الباقي"
      : targetHood
        ? "Move to Hood"
        : "Move to Rest";
  const renderList = (rows: string[], hood = false) => {
    const others = marker && marker.hood === hood ? rows.filter((id) => id !== marker.id) : [];
    return (
      <ol className="ds-layer-list" aria-label={copy.layers.topFirst}>
        {rows.map((id, index) => {
          const object = doc.objectsById[id]!;
          const artwork =
            object.kind === "artwork"
              ? editor.catalog.artworks.find((a) => a.id === object.artwork.id)
              : undefined;
          const vector = object.kind === "shape" || object.kind === "sticker" ? object : undefined;
          const name = vector ? vectorName(vector, locale) : (artwork?.name[locale] ?? object.name);
          const raster = rasterLayer(editor, object);
          const upload =
            object.kind === "image" ? controller.uploads.resolve(object.assetId) : undefined;
          const thumb = (
            <>
              {vector ? (
                <VectorPreview
                  object={vector}
                  className="ds-vector-thumb"
                  title={copy.vectors[vector.kind]}
                />
              ) : raster?.edited ? (
                <EditedThumbnail
                  source={raster.source}
                  draft={raster.draft}
                  title={copy.uploads.type}
                />
              ) : upload || artwork ? (
                // Next supplies the same responsive URLs. The native thumbnail
                // needs no load callback or explicit decode on each return to Layers.
                <img
                  {...getImageProps({
                    src: upload?.thumbnail ?? artwork!.thumbnail.src,
                    unoptimized: !!upload,
                    sizes: upload ? undefined : "32px",
                    width: 36,
                    height: 36,
                    alt: upload ? copy.uploads.type : "",
                    draggable: false,
                  }).props}
                />
              ) : (
                <Icon name={object.kind === "text" ? "text" : "image"} />
              )}
            </>
          );
          const selected = state.selection[side].includes(id);
          const lock = `${object.locked ? copy.editor.unlock : copy.editor.lock} · ${name}`;
          const visibility = `${object.visible ? copy.editor.hide : copy.editor.show} · ${name}`;
          const reorder = `${copy.layers.drag} · ${name}. ${copy.layers.position} ${(index + 1).toLocaleString(locale)} / ${rows.length.toLocaleString(locale)}`;
          const dropBefore = marker?.index != null && others[marker.index] === id;
          const dropAfter = marker?.index === others.length && others.at(-1) === id;
          return (
            <li
              key={id}
              className="ds-editor-layer"
              data-layer-id={id}
              onClick={(event) => {
                if (event.target === event.currentTarget)
                  selectLayer(side, [id], event.shiftKey || event.metaKey || event.ctrlKey);
              }}
              data-garment-part={object.garmentPart}
              data-selected={selected}
              data-visible={object.visible}
              data-locked={object.locked}
              data-dragging={marker?.id === id}
              data-insert={dropBefore ? "before" : dropAfter ? "after" : undefined}
            >
              {marker?.id === id && (
                <div ref={preview} aria-hidden="true" popover="manual" className="ds-layer-ghost">
                  <span className="ds-layer-thumbnail">{thumb}</span>
                  <bdi>{name}</bdi>
                  <StudioIcon name="grip" />
                </div>
              )}
              <label className="ds-layer-select" title={copy.editor.multiHint}>
                <input
                  type="checkbox"
                  checked={selected}
                  aria-label={`${copy.editor.select}: ${name}`}
                  onChange={() => {
                    selectLayer(side, [id], true);
                  }}
                />
              </label>
              <button
                type="button"
                className="ds-layer-name"
                title={`${copy.editor.select} · ${name}`}
                aria-label={name}
                aria-pressed={selected}
                onClick={(event) =>
                  selectLayer(side, [id], event.shiftKey || event.metaKey || event.ctrlKey)
                }
              >
                <span className="ds-layer-thumbnail">{thumb}</span>
                <span className="ds-layer-text">
                  <bdi>{name}</bdi>
                  {object.garmentPart && (
                    <small className="ds-layer-part">
                      {garmentPartCopy[locale].parts[logicalRegion(object.garmentPart)]}
                    </small>
                  )}
                  {wrapToolsAvailable && object.seamWrap && (
                    <span
                      className="ds-seam-badge"
                      role="img"
                      title={copy.seams.enabled}
                      aria-label={copy.seams.enabled}
                    >
                      <StudioIcon name="seamWrap" />
                    </span>
                  )}
                </span>
              </button>
              <button
                className="ds-layer-button"
                type="button"
                aria-label={lock}
                title={lock}
                aria-pressed={object.locked}
                onClick={() => controller.flag(id, "locked")}
              >
                <StudioIcon name={object.locked ? "lock" : "unlock"} />
              </button>
              <button
                className="ds-layer-button"
                type="button"
                aria-label={visibility}
                title={visibility}
                aria-pressed={object.visible}
                disabled={object.locked}
                onClick={() => controller.flag(id, "visible")}
              >
                <StudioIcon name={object.visible ? "eye" : "eyeOff"} />
              </button>
              <button
                className="ds-layer-button ds-layer-grip"
                type="button"
                aria-label={reorder}
                title={reorder}
                aria-keyshortcuts="ArrowUp ArrowDown Home End"
                disabled={object.locked || !object.visible || (!grouped && rows.length < 2)}
                {...handleEvents(id)}
                onKeyDown={(e) => {
                  const destinations = {
                    ArrowUp: index - 1,
                    ArrowDown: index + 1,
                    Home: 0,
                    End: rows.length - 1,
                  };
                  if (!Object.hasOwn(destinations, e.key)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  if (drag.current) return;
                  const next = destinations[e.key as keyof typeof destinations];
                  if (controller.insertLayer(side, id, hood, next)) announce(id);
                }}
              >
                <StudioIcon name="grip" />
              </button>
            </li>
          );
        })}
      </ol>
    );
  };
  return (
    <div className="ds-editor-layers" ref={destination("layers")} tabIndex={-1}>
      <header className="ds-layer-heading">
        <h2 id="ds-layers-title" className={onInspect ? "ds-accessible-help" : undefined}>
          <StudioIcon className="ds-label-icon" name="layers" />
          {copy.layers.title} <span>({rows.length.toLocaleString(locale)})</span>
        </h2>
        {(!!onInspect ||
          rows.length > 0 ||
          state.project.sides[side === "back" ? "front" : "back"].layerOrder.length > 0) && (
          <SideTarget editor={editor} copy={copy} locale={locale} label={copy.editor.layerSide} />
        )}
        {onInspect &&
          !!state.selection[side].length &&
          state.selection[side].every(
            (id) => doc.objectsById[id]?.visible && !doc.objectsById[id]?.locked,
          ) && (
            <button
              className="ds-layer-edit ds-layer-button"
              type="button"
              onClick={inspect}
              title={title}
              aria-label={title}
            >
              <StudioIcon name="pencil" /> {locale === "ar" ? "تعديل" : "Edit"}
            </button>
          )}
        {grouped && focused && (
          <button
            className="ds-layer-move"
            title={moveLabel}
            aria-label={moveLabel}
            data-tooltip={moveLabel}
            type="button"
            disabled={focused.locked || !focused.visible}
            onClick={(event) => {
              const panel = event.currentTarget.closest(".ds-editor-layers");
              if (controller.insertLayer(side, focused.id, targetHood, 0)) {
                const group = panel?.querySelector<HTMLDetailsElement>(
                  '[data-group="' + (targetHood ? "hood" : "body") + '"]',
                );
                if (group) group.open = true;
                announce(focused.id);
              }
            }}
          >
            <StudioIcon name="transferSurface" />
          </button>
        )}
      </header>
      {grouped
        ? [true, false].map((hood) => {
            const items = rows.filter((id) => isHood(doc.objectsById[id]!.garmentPart) === hood);
            const title = hood
              ? locale === "ar"
                ? "الطاقية"
                : "Hood"
              : locale === "ar"
                ? "باقي الهودي"
                : "Rest of hoodie";
            return (
              <details
                key={hood ? "hood" : "body"}
                data-active={hood === (state.hoodView !== "hidden" && isHood(focused?.garmentPart))}
                data-drop={marker?.hood === hood && marker?.index != null}
                className="ds-back-group"
                data-group={hood ? "hood" : "body"}
                open
              >
                <summary title={title} aria-label={title}>
                  {hood ? title : locale === "ar" ? "الباقي" : "Rest"}
                  <span>{items.length.toLocaleString(locale)}</span>
                </summary>
                {renderList(items, hood)}
              </details>
            );
          })
        : rows.length
          ? renderList(rows)
          : !incoming.length && (
              <div className="ds-empty">
                <StudioIcon name="layers" />
                <h3>{copy.layers.empty}</h3>
                <p>{copy.layers.hint}</p>
              </div>
            )}
      {wrapToolsAvailable && (
        <LinkedLayers parts={incoming} editor={editor} copy={copy} locale={locale} />
      )}
      <span className="ds-layer-announcement" role="status">
        {status}
      </span>
    </div>
  );
}
