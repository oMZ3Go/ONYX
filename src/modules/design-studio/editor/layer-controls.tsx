import { rasterLayer } from "./raster-source";
import { getImageProps } from "next/image";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { Icon } from "@/components/icon";
import { StudioIcon } from "../components/studio-icon";
import { EditedThumbnail } from "../components/image-editor";
import { garmentPartCopy } from "../components/garment-part-copy";
import { logicalRegion } from "./garment-parts";
import type { LocalizedStudioProps, Side } from "../types";
import { SideTarget } from "../components/side-target";
import { VectorPreview } from "./vector-preview";
import { vectorName } from "./vector-catalog";
import { LinkedLayers } from "./seam-controls";
import { seamScene } from "./seam-mapping";
import type { Editor } from "./use-editor";

interface Drag {
  id: string;
  side: Side;
  revision: number;
  pointer: number;
  startedAt: number;
  startY: number;
  index: number;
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

function insertion(list: HTMLOListElement, drag: Drag) {
  if (!list.contains(document.elementFromPoint(drag.x, drag.y))) return null;
  // Compare row midpoints in viewport coordinates. Exclude the placeholder
  // from the insertion index, but keep its height in the native scroller.
  let low = 0,
    high = list.children.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    const { top, height } = list.children[mid]!.getBoundingClientRect();
    if (drag.y < top + height / 2) high = mid;
    else low = mid + 1;
  }
  return low > drag.index ? low - 1 : low;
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
  const list = useRef<HTMLOListElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const scrollFrame = useRef(0);
  const [marker, setMarker] = useState<{ id: string; index: number | null } | null>(null);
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
    if (drag.current !== active || !list.current) return;
    const index = insertion(list.current, active);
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
      old?.id === active.id && old.index === index ? old : { id: active.id, index },
    );
    if (el && Math.abs(step) >= 0.5) {
      el.scrollBy({ top: step, behavior: "instant" });
      scrollFrame.current = requestAnimationFrame(() => track(active));
    }
  };
  const start = (event: PointerEvent<HTMLButtonElement>, id: string) => {
    if (event.button !== 0 || !event.isPrimary || drag.current || !list.current) return;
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
      index: rows.indexOf(id),
      touch: event.pointerType === "touch",
      width: list.current.clientWidth,
      startedAt: event.timeStamp,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      handle: event.currentTarget,
      scope,
      scroller: scrollOwner(list.current),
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
    const index =
      active.moving && interactive(active.handle) && list.current
        ? insertion(list.current, active)
        : null;
    endDrag();
    if (
      index !== null &&
      controller.moveLayer(active.side, active.id, rows.length - 1 - index, active.revision)
    ) {
      announce(active.id);
    }
  };
  const inspect = () => {
    onInspect?.();
    requestAnimationFrame(() => {
      if (document.activeElement === document.body)
        document.querySelector<HTMLElement>(".ds-element-summary")?.focus({ preventScroll: true });
    });
  };
  const others = marker ? rows.filter((id) => id !== marker.id) : [];
  const actions = [
    {
      label: copy.layers.front,
      icon: "toFront",
      direction: "forward",
      run: () => controller.order("front"),
    },
    {
      label: copy.layers.up,
      icon: "forward",
      direction: "forward",
      run: () => controller.stepOrder("forward"),
    },
    {
      label: copy.layers.down,
      icon: "backward",
      direction: "backward",
      run: () => controller.stepOrder("backward"),
    },
    {
      label: copy.layers.back,
      icon: "toBack",
      direction: "backward",
      run: () => controller.order("back"),
    },
  ] as const;
  return (
    <div className="ds-editor-layers">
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
        {onInspect && !!state.selection[side].length && (
          <button
            className="ds-layer-edit ds-layer-button"
            type="button"
            onClick={inspect}
            title={copy.properties.element}
            aria-label={copy.properties.element}
          >
            <StudioIcon name="pencil" /> {state.selection[side].length.toLocaleString(locale)}
          </button>
        )}
      </header>
      {rows.length ? (
        <>
          <div className="ds-layer-order-tools" hidden={!state.selection[side].length}>
            <div role="group" title={copy.layers.topFirst} aria-label={copy.layers.order}>
              {actions.map(({ icon, label, direction, run }) => (
                <button
                  key={icon}
                  type="button"
                  aria-label={label}
                  title={label}
                  disabled={!controller.canStepOrder(direction)}
                  onClick={() => {
                    run();
                    announce(state.selection[side][0]!);
                  }}
                >
                  <StudioIcon name={icon} />
                </button>
              ))}
            </div>
          </div>
          <ol ref={list} className="ds-layer-list" aria-label={copy.layers.topFirst}>
            {rows.map((id, index) => {
              const object = doc.objectsById[id]!;
              const artwork =
                object.kind === "artwork"
                  ? editor.catalog.artworks.find((a) => a.id === object.artwork.id)
                  : undefined;
              const vector =
                object.kind === "shape" || object.kind === "sticker" ? object : undefined;
              const name = vector
                ? vectorName(vector, locale)
                : (artwork?.name[locale] ?? object.name);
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
                      controller.select(
                        side,
                        [id],
                        event.shiftKey || event.metaKey || event.ctrlKey,
                      );
                  }}
                  data-garment-part={object.garmentPart}
                  data-selected={selected}
                  data-visible={object.visible}
                  data-locked={object.locked}
                  data-dragging={marker?.id === id}
                  data-insert={dropBefore ? "before" : dropAfter ? "after" : undefined}
                >
                  {marker?.id === id && (
                    <div
                      ref={preview}
                      aria-hidden="true"
                      popover="manual"
                      className="ds-layer-ghost"
                    >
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
                        controller.select(side, [id], true);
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
                      controller.select(
                        side,
                        [id],
                        event.shiftKey || event.metaKey || event.ctrlKey,
                      )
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
                      {object.seamWrap && (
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
                    disabled={object.locked || !object.visible || rows.length < 2}
                    onPointerDown={(e) => start(e, id)}
                    onPointerMove={move}
                    onPointerUp={finish}
                    onPointerCancel={(e) => {
                      if (activeDrag(e)) endDrag();
                    }}
                    onBlur={(e) => {
                      if (drag.current?.handle === e.currentTarget) endDrag();
                    }}
                    onLostPointerCapture={(e) => {
                      if (activeDrag(e) && !e.currentTarget.hasPointerCapture(e.pointerId))
                        endDrag();
                    }}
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
                      if (controller.moveLayer(side, id, rows.length - 1 - next)) announce(id);
                    }}
                  >
                    <StudioIcon name="grip" />
                  </button>
                </li>
              );
            })}
          </ol>
        </>
      ) : (
        !incoming.length && (
          <div className="ds-empty">
            <StudioIcon name="layers" />
            <h3>{copy.layers.empty}</h3>
            <p>{copy.layers.hint}</p>
          </div>
        )
      )}
      <LinkedLayers parts={incoming} editor={editor} copy={copy} locale={locale} />
      <span className="ds-layer-announcement" role="status">
        {status}
      </span>
    </div>
  );
}
