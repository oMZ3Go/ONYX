"use client";
import "./tooltips.css";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export function Tooltips() {
  const mount = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const id = useId();
  useEffect(() => {
    const canvas = document.body;
    const buttons =
      "[data-tooltip],button[aria-label]:not(.ds-object-hit,.ds-transform-handle,.ds-seam-hit),[role=menuitem][aria-label]";
    let timer: number | undefined;
    let active: HTMLElement | null = null;
    let touch = false;
    function hide() {
      window.clearTimeout(timer);
      active = null;
      setTarget(null);
    }
    function show(event: Event) {
      const button =
        event.target instanceof Element ? event.target.closest<HTMLElement>(buttons) : null;
      if (!button || !canvas.contains(button) || button === active) return;
      if (button.closest(".ds-tour,[data-tour-inactive]")) {
        hide();
        return;
      }
      if (event instanceof PointerEvent) {
        if (event.pointerType === "touch" || event.buttons) return;
        touch = false;
      } else if (touch || !button.matches(":focus-visible")) return;
      hide();
      active = button;
      timer = window.setTimeout(
        () => {
          if (button.isConnected && button.getClientRects().length && !button.closest("[inert]"))
            setTarget(button);
        },
        event.type === "focusin" ? 220 : 400,
      );
    }
    function leave(event: Event) {
      const next = (event as FocusEvent).relatedTarget;
      if (active && (!(next instanceof Node) || !active.contains(next))) hide();
    }
    function press(event: PointerEvent) {
      touch = event.pointerType === "touch";
      hide();
    }
    function key(event: KeyboardEvent) {
      touch = false;
      if (event.key === "Escape") hide();
    }
    canvas.addEventListener("pointerover", show);
    canvas.addEventListener("pointerout", leave);
    canvas.addEventListener("focusin", show);
    canvas.addEventListener("focusout", leave);
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("dragstart", hide, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", hide);
    window.addEventListener("resize", hide);
    document.addEventListener("scroll", hide, true);
    return () => {
      window.clearTimeout(timer);
      canvas.removeEventListener("pointerover", show);
      canvas.removeEventListener("pointerout", leave);
      canvas.removeEventListener("focusin", show);
      canvas.removeEventListener("focusout", leave);
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("dragstart", hide, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", hide);
      window.removeEventListener("resize", hide);
      document.removeEventListener("scroll", hide, true);
    };
  }, []);
  useLayoutEffect(() => {
    if (!target || !bubble.current) return;
    const tip = bubble.current;
    tip.showPopover?.();
    const trigger = target.getBoundingClientRect(),
      size = tip.getBoundingClientRect();
    const gap = 8;
    const edge = 6;
    const editingRail = target.closest(".ds-editing-rail,.studio-tools");
    const viewRail = target.closest(
      '.ds-context-toolbar[data-mobile="true"],.ds-page[data-layout="split"] .ds-context-toolbar',
    );
    const right = trigger.right + gap,
      leftEdge = trigger.left - size.width - gap;
    const alongside =
      editingRail && right + size.width <= innerWidth - edge
        ? right
        : leftEdge >= edge
          ? leftEdge
          : right;
    const sideFits =
      (editingRail || viewRail) && alongside >= edge && alongside + size.width <= innerWidth - edge;
    const above = trigger.top - size.height - gap;
    const verticalFallback = above >= edge ? above : trigger.bottom + gap;
    const top = sideFits ? trigger.top + (trigger.height - size.height) / 2 : verticalFallback;
    const left = sideFits ? alongside : trigger.left + (trigger.width - size.width) / 2;
    tip.style.top = `${Math.max(edge, Math.min(innerHeight - size.height - edge, top))}px`;
    tip.style.left = `${Math.max(edge, Math.min(innerWidth - size.width - edge, left))}px`;
    const original = target.getAttribute("aria-describedby");
    target.setAttribute("aria-describedby", [original, id].filter(Boolean).join(" "));
    const observer = new MutationObserver(() => {
      if (!target.isConnected || !target.getClientRects().length || target.closest("[inert]"))
        setTarget(null);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (original) target.setAttribute("aria-describedby", original);
      else target.removeAttribute("aria-describedby");
    };
  }, [target, id]);
  const studio =
    target?.closest("dialog[open],:popover-open,.ds-page") ?? target?.ownerDocument.body;
  const shortcut = target?.getAttribute("aria-keyshortcuts");
  const mac = target && /Mac|iPad|iPhone/.test(navigator.platform);
  const text = target?.dataset.tooltip || target?.getAttribute("aria-label") || target?.textContent;
  return (
    <>
      <span hidden ref={mount} />
      {studio &&
        target &&
        text &&
        createPortal(
          <div id={id} popover="manual" role="tooltip" ref={bubble} className="ds-tool-tooltip">
            {text}
            {shortcut && (
              <kbd dir="ltr">
                {shortcut
                  .split(" ")
                  .at(mac ? 1 : 0)
                  ?.replace("Meta+", "⌘")
                  .replace("Control+", "Ctrl+") ?? shortcut}
              </kbd>
            )}
          </div>,
          studio,
        )}
    </>
  );
}
