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
import type { LocalizedStudioProps, ViewMode } from "../types";
import { useStudioGuides } from "../use-studio-guides";
import { Icon } from "@/components/icon";
import { direction } from "@/i18n/config";
import { StudioIcon } from "./studio-icon";
import { StudioOverlayHeading } from "./studio-overlay-heading";

type Destination = { side: DockSide; index: number };
const panelIcons = {
  library: "folder",
  properties: "workspaceTools",
  layers: "layers",
} as const;
interface Props extends LocalizedStudioProps {
  layout: DesktopLayout;
  onChange: (change: (current: DesktopLayout) => DesktopLayout) => void;
  onClose: () => void;
  open: boolean;
  onClosed: () => void;
  view: ViewMode;
  columnWidths: readonly [number, number, number];
  onView: (view: ViewMode) => void;
  onFit: () => void;
}
export function ArrangeWorkspace({
  layout,
  onChange,
  locale,
  copy,
  onClose,
  open,
  onClosed,
  view,
  columnWidths,
  onView,
  onFit,
}: Props) {
  const dialog = useStudioDialog(open, onClosed);
  const [guides, setGuide] = useStudioGuides();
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
      <StudioOverlayHeading
        id="ds-arrange-title"
        title={copy.arrangement.title}
        closeLabel={copy.overlayTools.closeArrange}
        onClose={onClose}
      />
      <div className="ds-overlay-body ds-arrange-body">
        <section className="ds-arrange-context">
          <h3>{copy.arrangement.canvas}</h3>
          <button type="button" className="ds-arrange-fit" onClick={onFit}>
            <StudioIcon name="fit" /> {copy.workspace.fit}
          </button>
          <label className="ds-arrange-view">
            {copy.workspace.view}
            <select value={view} onChange={(event) => onView(event.target.value as ViewMode)}>
              {(["front", "back", "both"] as const).map((side) => (
                <option key={side} value={side}>
                  {copy.workspace[side]}
                </option>
              ))}
            </select>
          </label>
          <div className="ds-arrange-toggles">
            {(["outline", "grid"] as const).map((flag) => (
              <button
                key={flag}
                type="button"
                aria-pressed={guides[flag]}
                onClick={() => setGuide(flag, !guides[flag])}
              >
                {flag === "grid" ? <Icon name="grid" /> : <StudioIcon name="garmentOutline" />}
                {flag === "grid" ? copy.workspace.grid : copy.seams.outline}
                <span aria-hidden="true" />
              </button>
            ))}
          </div>
          <p id="ds-arrange-hint">{copy.arrangement.hint}</p>
        </section>
        <section className="ds-arrange-layout">
          <h3>{copy.arrangement.layout}</h3>
          <div
            className="ds-arrange-plan"
            dir="ltr"
            aria-hidden="true"
            style={{
              gridTemplateColumns: columnWidths
                .map((width) => `minmax(0, ${Math.max(1, width)}fr)`)
                .join(" "),
            }}
          >
            {(["left", "canvas", "right"] as const).map((region) =>
              region === "canvas" ? (
                <span className="ds-arrange-plan-canvas" key={region}>
                  <svg
                    viewBox="0 0 96 62"
                    fill="none"
                    stroke="currentColor"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M37 9c1-5 5-7 11-7s10 2 11 7l4 4 7 3 24 24-7 8-20-15-1 25H30l-1-25-20 15-7-8 24-24 7-3Z" />
                  </svg>
                </span>
              ) : (
                <span
                  className="ds-arrange-plan-rail"
                  key={region}
                  data-collapsed={layout.collapsed[region]}
                >
                  {layout.columns[region].map((id) => (
                    <span key={id} data-hidden={layout.hidden.includes(id)}>
                      <StudioIcon name={panelIcons[id]} />
                    </span>
                  ))}
                </span>
              ),
            )}
          </div>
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
                          <StudioIcon className="ds-arrange-panel-icon" name={panelIcons[id]} />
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
                          </button>
                          {(["up", "down"] as const).map((action) => (
                            <button
                              key={action}
                              data-layout-action={action}
                              type="button"
                              disabled={action === "up" ? index === 0 : index === ids.length - 1}
                              title={copy.arrangement[action]}
                              aria-label={`${copy.arrangement[action]} · ${labels[id]}`}
                              onClick={() =>
                                move(id, side, index + (action === "up" ? -1 : 1), action)
                              }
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
                    data-drop-end={
                      destination?.side === side && destination.index === filtered.length
                    }
                  />
                </section>
              );
            })}
          </div>
        </section>
      </div>
      <footer className="ds-overlay-footer">
        <button type="button" onClick={() => onChange(() => defaultDesktopLayout())}>
          <StudioIcon name="reset" />
          {copy.arrangement.reset}
        </button>
        <button type="button" className="ds-arrange-done ds-overlay-primary" onClick={onClose}>
          {copy.arrangement.done}
          <StudioIcon name="check" />
        </button>
      </footer>
    </dialog>
  );
}
