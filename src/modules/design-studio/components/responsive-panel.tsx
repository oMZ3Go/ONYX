import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { MobileTabIcon, MobileTabMenu, mobileTabLabel, type MobileTab } from "./mobile-panel-tabs";
import { StudioIcon } from "./studio-icon";
import { direction } from "@/i18n/config";
import type { LocalizedStudioProps, Panel } from "../types";

const query = "(max-width: 999px)";
function subscribe(callback: () => void) {
  const media = matchMedia(query);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
const snapshot = () => matchMedia(query).matches;
const serverSnapshot = () => false;
export function useCompactLayout() {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

/** One nonmodal sheet keeps both editing contexts when switching destinations. */
export function MobileTools({
  locale,
  copy,
  panel,
  suspended,
  reviewing,
  onClose,
  onChat,
  library,
  inspector,
  tab,
  onTab,
  fullscreen,
  onFullscreen,
  pinned,
  onPin,
}: LocalizedStudioProps & {
  panel: Panel;
  suspended: boolean;
  reviewing: boolean;
  onClose: () => void;
  onChat?: () => void;
  library: ReactNode;
  inspector: ReactNode;
  tab: MobileTab;
  onTab: (tab: MobileTab) => void;
  fullscreen: boolean;
  onFullscreen: () => void;
  pinned: boolean;
  onPin: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const wasSuspended = useRef(suspended);
  // Keep the last title and body paired throughout the exit animation.
  const [activeTab, setActiveTab] = useState(tab);
  if (panel && tab !== activeTab) setActiveTab(tab);
  const active = activeTab === "layers" || activeTab === "properties" ? "inspector" : "library";
  const open = panel !== null && !suspended;
  const dismiss = useEffectEvent(onClose);
  const announcePanel = useEffectEvent(() => {
    if (!suspended && !reviewing)
      dialog.current
        ?.querySelector<HTMLElement>("#ds-sheet-tabs, #ds-sheet-heading")
        ?.focus({ preventScroll: true });
  });
  useEffect(() => {
    const element = dialog.current!;
    const resuming = wasSuspended.current && !suspended;
    wasSuspended.current = suspended;
    if (open) {
      element.show();
      if (resuming) document.getElementById("ds-fullscreen")?.focus({ preventScroll: true });
    }
    if (!element.open) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const style = getComputedStyle(element);
    const duration = style.getPropertyValue("--ds-reveal").trim();
    const animation = element.animate(
      open
        ? [
            { opacity: 0, transform: "translateY(10px)" },
            { opacity: 1, transform: "translateY(0)" },
          ]
        : [
            { opacity: 1, transform: "translateY(0)" },
            { opacity: 0, transform: "translateY(10px)" },
          ],
      {
        duration:
          reduced || suspended ? 0 : parseFloat(duration) * (duration.endsWith("ms") ? 1 : 1000),
        easing: style.getPropertyValue("--ds-ease").trim(),
        fill: "both",
      },
    );
    let current = true;
    void animation.finished
      .then(() => {
        if (current && !open) element.close();
        if (current) animation.cancel();
      })
      .catch(() => {});
    return () => {
      current = false;
      animation.cancel();
    };
  }, [open, suspended]);
  useEffect(() => {
    if (panel) announcePanel();
  }, [panel, tab]);
  useEffect(() => {
    if (!open || reviewing) return;
    const keyboard = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        document.querySelector('[popover="auto"]:popover-open, dialog:modal') ||
        event
          .composedPath()
          .some((node) => node instanceof Element && node.matches("[data-text-editing]"))
      )
        return;
      if (event.key === "Tab" && fullscreen) {
        const controls = Array.from(
          dialog.current!.querySelectorAll<HTMLElement>(
            "button, a[href], input, textarea, select, summary, [tabindex]",
          ),
        ).filter(
          (el) =>
            el.tabIndex >= 0 &&
            !el.matches(":disabled") &&
            !el.closest("[inert]") &&
            el.checkVisibility(),
        );
        const first = controls.at(0),
          last = controls.at(-1);
        if (document.activeElement === (event.shiftKey ? first : last)) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus({ preventScroll: true });
        }
        return;
      }
      if (event.key !== "Escape") return;
      event.preventDefault();
      dismiss();
    };
    document.addEventListener("keydown", keyboard);
    return () => document.removeEventListener("keydown", keyboard);
  }, [open, fullscreen, reviewing]);
  return (
    <dialog
      ref={dialog}
      id="ds-mobile-tools"
      className="ds-panel-dialog ds-mobile-sheet"
      data-active-panel={active}
      data-tab={activeTab}
      data-fullscreen={fullscreen}
      data-pinned={pinned}
      dir={direction(locale)}
      aria-labelledby={fullscreen ? "ds-sheet-tabs" : "ds-sheet-heading"}
      aria-modal={fullscreen}
      inert={!open || reviewing}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
    >
      <div className="ds-sheet-heading">
        {fullscreen ? (
          <MobileTabMenu group="all" selected={activeTab} copy={copy} onSelect={onTab} />
        ) : (
          <h2 id="ds-sheet-heading" tabIndex={-1}>
            <MobileTabIcon tab={activeTab} />
            <span>{mobileTabLabel(activeTab, copy)}</span>
          </h2>
        )}
        {onChat && (
          <button
            type="button"
            className="ds-rabbit-return"
            aria-label={locale === "ar" ? "مساعد أونيكس" : "ONYX assistant"}
            onClick={onChat}
          >
            ONYX
          </button>
        )}
        <button
          type="button"
          className="ds-sheet-fullscreen"
          aria-pressed={fullscreen}
          aria-label={fullscreen ? copy.exitPanelFullscreen : copy.panelFullscreen}
          data-tooltip={fullscreen ? copy.exitPanelFullscreen : copy.panelFullscreen}
          onClick={onFullscreen}
        >
          <StudioIcon name={fullscreen ? "exitFullscreen" : "expand"} />
        </button>
        <button
          type="button"
          className="ds-sheet-pin"
          aria-pressed={pinned}
          aria-label={copy.pinPanel}
          data-tooltip={copy.pinPanel}
          onClick={onPin}
        >
          <StudioIcon name="panelPin" />
        </button>
        <button
          className="ds-sheet-close ds-dismiss"
          data-tooltip={copy.closePanel}
          type="button"
          onClick={onClose}
          aria-label={copy.closePanel}
        >
          <StudioIcon name="closePreview" />
        </button>
      </div>
      <div
        id="ds-library-panel"
        className="ds-mobile-body ds-library-host"
        hidden={active !== "library"}
      >
        {library}
      </div>
      <div
        id="ds-inspector-panel"
        className="ds-mobile-body ds-inspector-host"
        hidden={active !== "inspector"}
      >
        {inspector}
      </div>
    </dialog>
  );
}
