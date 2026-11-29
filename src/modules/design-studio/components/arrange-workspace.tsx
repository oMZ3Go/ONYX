import { clickedBackdrop, useStudioDialog } from "./use-studio-dialog";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  defaultDesktopLayout,
  dockSides,
  moveDesktopPanel,
  type DesktopLayout,
  type DesktopPanel,
  type DockSide,
} from "../desktop-layout";
import type { LocalizedStudioProps } from "../types";
import { direction } from "@/i18n/config";
import { StudioIcon } from "./studio-icon";

type Destination = { side: DockSide; index: number };
interface Props extends LocalizedStudioProps {
  layout: DesktopLayout;
  onChange: (change: (current: DesktopLayout) => DesktopLayout) => void;
  onClose: () => void;
  open: boolean;
  onClosed: () => void;
}
export function ArrangeWorkspace({
  layout,
  onChange,
  locale,
  copy,
  onClose,
  open,
  onClosed,
}: Props) {
  const dialog = useStudioDialog(open, onClosed);
  const pointer = useRef<{ id: DesktopPanel; pointerId: number } | null>(null);
  const [destination, setDestination] = useState<Destination | null>(null);
  const [dragged, setDragged] = useState<DesktopPanel | null>(null);
  const labels = {
    library: copy.library.title,
    properties: copy.arrangement.properties,
    layers: copy.layers.title,
  };
  const labelsBySide = { left: copy.arrangement.left, right: copy.arrangement.right };
  function cancel() {
    pointer.current = null;
    setDestination(null);
    setDragged(null);
  }
  useEffect(() => {
    window.addEventListener("blur", cancel);
    return () => window.removeEventListener("blur", cancel);
  }, []);
  function locate(event: PointerEvent) {
    const zone = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-layout-dock]");
    const side = zone?.dataset.layoutDock as DockSide | undefined;
    if (!side || !zone || !pointer.current) return null;
    const rows = Array.from(zone.querySelectorAll<HTMLElement>("[data-layout-row]")).filter(
      (el) => el.dataset.layoutRow !== pointer.current!.id,
    );
    const index = rows.findIndex((el) => {
      const box = el.getBoundingClientRect();
      return event.clientY < box.top + box.height / 2;
    });
    return { side, index: index < 0 ? rows.length : index };
  }
  function move(id: DesktopPanel, side: DockSide, index: number, action?: string) {
    onChange((current) => moveDesktopPanel(current, id, side, index));
    if (action)
      requestAnimationFrame(() => {
        const row = dialog.current?.querySelector<HTMLElement>(`[data-layout-row="${id}"]`);
        const trigger =
          row?.querySelector<HTMLButtonElement>(
            `[data-layout-action="${action}"]:not(:disabled)`,
          ) ?? row?.querySelector<HTMLButtonElement>('[data-layout-action="side"]');
        trigger?.focus({ preventScroll: true });
      });
  }
  return (
    <dialog
      ref={dialog}
      id="ds-arrange-dialog"
      data-open={open}
      inert={!open}
      className="ds-overlay ds-arrange-dialog"
      aria-labelledby="ds-arrange-title"
      aria-describedby="ds-arrange-hint"
      dir={direction(locale)}
      onCancel={(event) => {
        event.preventDefault();
        if (pointer.current) cancel();
        else onClose();
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape" && pointer.current) {
          event.preventDefault();
          cancel();
        }
      }}
      onClick={(event) => {
        if (clickedBackdrop(event)) onClose();
      }}
    >
      <header className="ds-overlay-heading">
        <span className="ds-overlay-mark">
          <StudioIcon name="panel" />
        </span>
        <div>
          <h2 id="ds-arrange-title">{copy.arrangement.title}</h2>
          <p id="ds-arrange-hint">{copy.arrangement.hint}</p>
        </div>
        <button
          className="ds-overlay-close"
          type="button"
          aria-label={copy.overlayTools.closeArrange}
          onClick={onClose}
        >
          <StudioIcon name="closePreview" />
        </button>
      </header>
      <div className="ds-arrange-columns" dir="ltr">
        {dockSides.map((side) => {
          const ids = layout.columns[side];
          const filtered = ids.filter((id) => id !== dragged);
          return (
            <section
              key={side}
              data-layout-dock={side}
              className="ds-arrange-column"
              dir={direction(locale)}
              data-destination={destination?.side === side}
              aria-label={labelsBySide[side]}
            >
              <h3>
                <StudioIcon name={side === "left" ? "dockLeft" : "dockRight"} />
                {labelsBySide[side]}
              </h3>
              {ids.map((id, index) => {
                const hidden = layout.hidden.includes(id);
                const other = side === "left" ? "right" : "left";
                const sideLabel =
                  other === "left" ? copy.arrangement.moveLeft : copy.arrangement.moveRight;
                const dropBefore =
                  id !== dragged &&
                  destination?.side === side &&
                  destination.index === filtered.indexOf(id);
                return (
                  <div
                    key={id}
                    className="ds-arrange-row"
                    data-layout-row={id}
                    data-dragged={dragged === id}
                    data-hidden={hidden}
                    data-drop-before={dropBefore}
                  >
                    <div className="ds-arrange-name">
                      <span
                        className="ds-arrange-grip"
                        aria-hidden="true"
                        onPointerDown={(event) => {
                          if (event.button !== 0 || pointer.current) return;
                          event.preventDefault();
                          event.currentTarget.setPointerCapture(event.pointerId);
                          pointer.current = { id, pointerId: event.pointerId };
                          setDragged(id);
                        }}
                        onPointerMove={(event) => {
                          if (event.pointerId !== pointer.current?.pointerId) return;
                          const target = locate(event);
                          setDestination((old) =>
                            old?.side === target?.side && old?.index === target?.index
                              ? old
                              : target,
                          );
                        }}
                        onPointerUp={(event) => {
                          if (event.pointerId !== pointer.current?.pointerId) return;
                          const target = locate(event);
                          cancel();
                          if (target) move(id, target.side, target.index);
                        }}
                        onPointerCancel={cancel}
                        onLostPointerCapture={cancel}
                      >
                        <StudioIcon name="grip" />
                      </span>
                      <strong>{labels[id]}</strong>
                      <button
                        type="button"
                        aria-label={`${hidden ? copy.arrangement.show : copy.arrangement.hide} · ${labels[id]}`}
                        title={hidden ? copy.arrangement.show : copy.arrangement.hide}
                        aria-pressed={!hidden}
                        data-layout-action="visible"
                        onClick={() =>
                          onChange((cur) => ({
                            ...cur,
                            hidden: cur.hidden.includes(id)
                              ? cur.hidden.filter((p) => p !== id)
                              : [...cur.hidden, id],
                          }))
                        }
                      >
                        <StudioIcon name={hidden ? "eyeOff" : "eye"} />
                      </button>
                    </div>
                    <div className="ds-arrange-actions">
                      <button
                        type="button"
                        data-layout-action="side"
                        title={sideLabel}
                        aria-label={`${sideLabel} · ${labels[id]}`}
                        onClick={() => move(id, other, layout.columns[other].length, "side")}
                      >
                        <StudioIcon name={other === "left" ? "dockLeft" : "dockRight"} />
                        {sideLabel}
                      </button>
                      {(["up", "down"] as const).map((action) => (
                        <button
                          key={action}
                          data-layout-action={action}
                          type="button"
                          disabled={action === "up" ? index === 0 : index === ids.length - 1}
                          title={copy.arrangement[action]}
                          aria-label={`${copy.arrangement[action]} · ${labels[id]}`}
                          onClick={() => move(id, side, index + (action === "up" ? -1 : 1), action)}
                        >
                          <StudioIcon name={action === "up" ? "panelUp" : "panelDown"} />
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
              <div
                className="ds-arrange-end"
                data-drop-end={destination?.side === side && destination.index === filtered.length}
              />
            </section>
          );
        })}
      </div>
      <footer>
        <button type="button" onClick={() => onChange(() => defaultDesktopLayout())}>
          <StudioIcon name="reset" />
          {copy.arrangement.reset}
        </button>
        <button type="button" className="ds-arrange-done" onClick={onClose}>
          {copy.arrangement.done}
        </button>
      </footer>
    </dialog>
  );
}
