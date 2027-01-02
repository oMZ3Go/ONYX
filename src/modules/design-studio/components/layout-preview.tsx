import { useEffect, useEffectEvent, useRef, useState, type PointerEvent } from "react";
import {
  desktopPanels,
  otherPanel,
  panelTargetAt,
  panelTargets,
  placePanel,
  presets,
  type DesktopLayout,
  type DesktopPanel,
  type DropZone,
} from "../desktop-layout";
import { direction } from "@/i18n/config";
import type { LocalizedStudioProps } from "../types";
import { arrangementCopy } from "./arrangement-copy";
import { StudioIcon } from "./studio-icon";
import { garmentOutlinePath, garmentPartPath } from "../editor/vector-hoodie";

const icons = { library: "folder", layers: "layers" } as const;
const targetIcons = {
  "split-left": "dockLeft",
  "split-right": "dockRight",
  top: "panelUp",
  bottom: "panelDown",
  left: "chevron",
  right: "chevron",
} as const;
type Props = LocalizedStudioProps & {
  onboarding: boolean;
  draft: DesktopLayout;
  change: (next: DesktopLayout) => void;
  onPreview: (next: DesktopLayout) => void;
};

function HoodieOutline() {
  return (
    <span className="ds-layout-hoodie" aria-hidden="true">
      <svg
        viewBox="-32 -32 1838 951"
        preserveAspectRatio="xMidYMid meet"
        fill="none"
        stroke="currentColor"
        strokeLinejoin="round"
      >
        <path d={garmentOutlinePath("front")} vectorEffect="non-scaling-stroke" />
        <path
          opacity=".7"
          d={[
            garmentPartPath("front", "hood"),
            garmentPartPath("front", "waistband"),
            garmentPartPath("front", "pocket"),
          ].join(" ")}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </span>
  );
}

type Drag = {
  id: number;
  x: number;
  y: number;
  panel: DesktopPanel;
  bounds: DOMRect;
  targets: ReturnType<typeof panelTargets>;
  zone: DropZone | null;
  frame: number | null;
  moving: boolean;
};

/** All previews use physical panel positions. Only labels follow the locale. */
export function LayoutPreview({ locale, copy, onboarding, draft, change, onPreview }: Props) {
  const text = arrangementCopy[locale];
  const labels = { library: copy.library.title, layers: copy.layers.title };
  const pointer = useRef<Drag | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Pick<Drag, "panel" | "targets"> | null>(null);
  const dragged = drag?.panel;
  const [zone, setZone] = useState<DropZone | null>(null);
  const plan = dragged && zone ? placePanel(draft, dragged, zone) : draft;
  function finish(target: DropZone | null) {
    const start = pointer.current;
    if (!start) return;
    if (start.frame !== null) cancelAnimationFrame(start.frame);
    pointer.current = null;
    setDrag(null);
    setZone(null);
    if (target) change(placePanel(draft, start.panel, target));
    else if (start.moving) onPreview(draft);
  }
  const cancel = () => finish(null);
  const externalCancel = useEffectEvent(cancel);
  useEffect(() => {
    const cancelDrag = () => externalCancel();
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && pointer.current) {
        event.preventDefault();
        event.stopPropagation();
        cancelDrag();
      }
    };
    window.addEventListener("blur", cancelDrag);
    window.addEventListener("resize", cancelDrag);
    window.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("blur", cancelDrag);
      window.removeEventListener("resize", cancelDrag);
      window.removeEventListener("keydown", escape, true);
      const start = pointer.current;
      if (start?.frame != null) cancelAnimationFrame(start.frame);
    };
  }, []);
  function move(event: PointerEvent) {
    const start = pointer.current;
    if (!start || event.pointerId !== start.id) return;
    if (!start.moving) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < 5) return;
      start.moving = true;
      setDrag({ panel: start.panel, targets: start.targets });
    }
    start.x = event.clientX - start.bounds.left;
    start.y = event.clientY - start.bounds.top;
    if (start.frame !== null) return;
    const touch = event.pointerType === "touch";
    start.frame = requestAnimationFrame(() => {
      start.frame = null;
      if (ghost.current)
        ghost.current.style.transform = `translate3d(${start.x}px,${start.y - (touch ? 56 : 14)}px,0) translate(-50%,-50%)`;
      const target = panelTargetAt(start.targets, start.x, start.y, start.zone);
      if (start.zone === target) return;
      start.zone = target;
      setZone(target);
      onPreview(target ? placePanel(draft, start.panel, target) : draft);
    });
  }
  const side = draft.side === "left" ? "right" : "left";
  return (
    <div className="ds-arrange-layout">
      <fieldset className="ds-layout-choices" aria-label={copy.arrangement.layout}>
        {presets.map((preset) => (
          <label key={preset} data-choice={preset} data-active={plan.preset === preset}>
            <input
              type="radio"
              name="studio-layout"
              value={preset}
              checked={draft.preset === preset}
              onChange={() =>
                change({ ...draft, preset, collapsed: { library: false, layers: false } })
              }
            />
            <span
              className="ds-layout-map"
              aria-hidden="true"
              dir="ltr"
              data-preset={preset}
              data-edge={plan.side}
            >
              {desktopPanels.map((id) => (
                <span
                  key={id}
                  data-slot={id}
                  data-first={id === plan.first}
                  data-collapsed={plan.collapsed[id]}
                >
                  <StudioIcon name={icons[id]} />
                </span>
              ))}
              <HoodieOutline />
            </span>
            <span className="ds-choice-label">
              {text[preset]}{" "}
              <span>
                <StudioIcon name="check" />
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      {onboarding && (
        <p id="ds-arrange-hint">
          {locale === "ar"
            ? "من «عرض الهودي» اختر 3D لتغيير الوضعية وتعديل الرسم على القماش."
            : "Choose 3D in Hoodie view to change poses and edit artwork on the fabric."}
        </p>
      )}
      {!onboarding && (
        <>
          <p id="ds-arrange-hint" aria-live="polite">
            {dragged && zone ? [labels[dragged], text.drop[zone]].join(" · ") : text.drag}
          </p>
          <div
            ref={board}
            className="ds-layout-map ds-arrange-plan"
            data-preset={draft.preset}
            data-edge={draft.side}
            dir="ltr"
          >
            {desktopPanels.map((id) => (
              <div
                key={id}
                dir={direction(locale)}
                data-slot={id}
                data-first={id === draft.first}
                data-collapsed={draft.collapsed[id]}
                data-placeholder={dragged === id}
              >
                <span
                  className="ds-arrange-grip"
                  data-tooltip={labels[id]}
                  role="img"
                  aria-label={labels[id]}
                  onPointerDown={(event) => {
                    if (pointer.current || event.button !== 0) return;
                    event.preventDefault();
                    const bounds = board.current!.getBoundingClientRect();
                    const other = board
                      .current!.querySelector<HTMLElement>(`[data-slot="${otherPanel(id)}"]`)!
                      .getBoundingClientRect();
                    const targets = panelTargets(
                      bounds.width,
                      bounds.height,
                      other.left + other.width / 2 - bounds.left,
                    );
                    pointer.current = {
                      id: event.pointerId,
                      x: event.clientX,
                      y: event.clientY,
                      targets,
                      bounds,
                      panel: id,
                      zone: null,
                      frame: null,
                      moving: false,
                    };
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onPointerMove={move}
                  onPointerUp={(event) => {
                    if (event.pointerId !== pointer.current?.id) return;
                    const start = pointer.current;
                    finish(
                      start.moving
                        ? panelTargetAt(
                            start.targets,
                            event.clientX - start.bounds.left,
                            event.clientY - start.bounds.top,
                            start.zone,
                          )
                        : null,
                    );
                  }}
                  onLostPointerCapture={cancel}
                  onPointerCancel={cancel}
                >
                  <StudioIcon name="grip" />
                  <StudioIcon name={icons[id]} />
                </span>
                <button
                  type="button"
                  aria-label={
                    (draft.collapsed[id] ? copy.expandPanel : copy.collapsePanel) +
                    " · " +
                    labels[id]
                  }
                  data-tooltip={draft.collapsed[id] ? copy.expandPanel : copy.collapsePanel}
                  onClick={() =>
                    change({
                      ...draft,
                      collapsed: { ...draft.collapsed, [id]: !draft.collapsed[id] },
                    })
                  }
                >
                  <StudioIcon name={draft.collapsed[id] ? "eyeOff" : "eye"} />
                </button>
              </div>
            ))}
            <HoodieOutline />
            {drag && (
              <div className="ds-drop-targets" aria-hidden="true">
                {drag.targets.map(({ zone: target, ...bounds }) => (
                  <div key={target} style={bounds} data-drop={target} data-active={target === zone}>
                    <StudioIcon name={targetIcons[target]} />
                  </div>
                ))}
              </div>
            )}
            <div className="ds-arrange-ghost" aria-hidden="true" ref={ghost} hidden={!dragged}>
              {dragged && <StudioIcon name={icons[dragged]} />}
            </div>
          </div>
          <div className="ds-layout-buttons">
            <button
              type="button"
              data-layout-action="swap"
              onClick={() => change({ ...draft, first: otherPanel(draft.first) })}
            >
              <StudioIcon name="move" /> {text.swap}
            </button>
            {draft.preset !== "split" && (
              <button
                type="button"
                data-layout-action="side"
                onClick={() => change({ ...draft, side, followLocale: false })}
              >
                <StudioIcon name={side === "left" ? "dockLeft" : "dockRight"} />
                {side === "left" ? copy.arrangement.moveLeft : copy.arrangement.moveRight}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
