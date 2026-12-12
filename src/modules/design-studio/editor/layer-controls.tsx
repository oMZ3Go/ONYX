import Image from "next/image";
import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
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
  const rows = [...list.children].filter((el) => (el as HTMLElement).dataset.layerId !== drag.id);
  const index = rows.findIndex((el) => {
    const { top, height } = el.getBoundingClientRect();
    return drag.y < top + height / 2;
  });
  return index === -1 ? rows.length : index;
}

export function LayerControls({ editor, locale, copy }: { editor: Editor } & LocalizedStudioProps) {
  const { state, controller } = editor;
  const side = state.activeSide;
  const doc = state.project.sides[side];
  // Konva paints the canonical order from bottom to top. The list reads topmost first.
  const rows = [...doc.layerOrder].reverse();
  const { incoming } = seamScene(state.project, side, state.transient);
  const list = useRef<HTMLOListElement>(null);
  const drag = useRef<Drag | null>(null);
  const scrollFrame = useRef(0);
  const [marker, setMarker] = useState<{ id: string; index: number | null } | null>(null);
  const [status, setStatus] = useState("");
  const [showOrder, setShowOrder] = useState(false);
  const orderId = useId();
  const endDrag = () => {
    const active = drag.current;
    if (!active) return;
    drag.current = null;
    active.scope.disconnect();
    cancelAnimationFrame(scrollFrame.current);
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
    window.addEventListener("blur", endDrag);
    window.addEventListener("keydown", escape, true);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("blur", endDrag);
      window.removeEventListener("keydown", escape, true);
      document.removeEventListener("visibilitychange", hide);
      endDrag();
    };
  }, [side, state.view, state.project.revision]);

  const track = (active: Drag) => {
    if (drag.current !== active || !list.current) return;
    const index = insertion(list.current, active);
    setMarker((old) =>
      old?.id === active.id && old.index === index ? old : { id: active.id, index },
    );
    const el = active.scroller;
    if (!el || index === null) return;
    const { top, bottom } = el.getBoundingClientRect();
    const edge = Math.min(32, el.clientHeight / 4);
    const dy = active.y < top + edge ? -8 : active.y > bottom - edge ? 8 : 0;
    const previous = el.scrollTop;
    if (dy) el.scrollBy(0, dy);
    if (el.scrollTop !== previous) scrollFrame.current = requestAnimationFrame(() => track(active));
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
    cancelAnimationFrame(scrollFrame.current);
    track(active);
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
        <h2 id="ds-layers-title">
          <StudioIcon className="ds-label-icon" name="layers" />
          {copy.layers.title} <span>({rows.length.toLocaleString(locale)})</span>
          {!!rows.length && <small className="ds-layer-direction">{copy.layers.topFirst}</small>}
        </h2>
        {(rows.length > 0 ||
          state.project.sides[side === "back" ? "front" : "back"].layerOrder.length > 0) && (
          <SideTarget editor={editor} copy={copy} locale={locale} label={copy.editor.layerSide} />
        )}
        {!!rows.length && (
          <button
            type="button"
            className="ds-layer-order-toggle ds-layer-button"
            aria-expanded={showOrder}
            aria-label={copy.layers.order}
            title={copy.layers.order}
            aria-controls={orderId}
            onClick={() => setShowOrder(!showOrder)}
          >
            <StudioIcon name="toFront" />
          </button>
        )}
      </header>
      {rows.length ? (
        <>
          <div className="ds-layer-order-tools" id={orderId} data-expanded={showOrder}>
            <span title={copy.layers.topFirst}>{copy.layers.topFirst}</span>
            <div role="group" aria-label={copy.layers.order}>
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
              const upload =
                object.kind === "image" ? controller.uploads.resolve(object.assetId) : undefined;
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
                  data-garment-part={object.garmentPart}
                  data-selected={selected}
                  data-visible={object.visible}
                  data-locked={object.locked}
                  data-dragging={marker?.id === id}
                  data-insert={dropBefore ? "before" : dropAfter ? "after" : undefined}
                >
                  <label className="ds-layer-name" title={`${copy.editor.select} · ${name}`}>
                    <input
                      type="checkbox"
                      checked={selected}
                      aria-label={`${copy.editor.select}: ${name}`}
                      onChange={() => controller.select(side, [id], true)}
                    />
                    <span className="ds-layer-thumbnail">
                      {vector ? (
                        <VectorPreview
                          object={vector}
                          className="ds-vector-thumb"
                          title={copy.vectors[vector.kind]}
                        />
                      ) : upload && object.kind === "image" && object.imageEdit ? (
                        <EditedThumbnail
                          source={{ ...upload.record.pixels, src: upload.thumbnail }}
                          draft={{ crop: object.crop, imageEdit: object.imageEdit }}
                          title={copy.uploads.type}
                        />
                      ) : upload ? (
                        <Image
                          unoptimized
                          src={upload.thumbnail}
                          width={36}
                          height={36}
                          alt={copy.uploads.type}
                          draggable={false}
                        />
                      ) : artwork ? (
                        <Image
                          src={artwork.thumbnail.src}
                          width={36}
                          height={36}
                          sizes="32px"
                          alt=""
                          draggable={false}
                        />
                      ) : (
                        <Icon name={object.kind === "text" ? "text" : "image"} />
                      )}
                    </span>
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
                  </label>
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
