"use client";

import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEntering } from "../entrance/gate";
import { StudioIcon } from "./studio-icon";

type Tone = "info" | "success" | "warning" | "error" | "progress";
export type StudioNotice = { tone: Tone; text: string; key?: string; action?: string };
const eventName = "onyx-studio-notice";
export function notifyStudio(notice: StudioNotice) {
  document.dispatchEvent(new CustomEvent(eventName, { detail: notice }));
}

export function resolveStudioNotice(key: string) {
  document.dispatchEvent(new CustomEvent(eventName, { detail: { key } }));
}

type Message = StudioNotice & { id: string; project?: boolean; modal?: Element };
type Queue = { current?: Message; next: Message[]; leaving?: boolean };
type Operation =
  | { type: "show"; message: Message }
  | { type: "removeProject" }
  | { type: "resolve"; key: string }
  | { type: "dismiss" }
  | { type: "exited"; message: Message };
function update(state: Queue, event: Operation): Queue {
  if (event.type === "exited")
    return state.leaving && state.current === event.message
      ? { current: state.next[0], next: state.next.slice(1) }
      : state;
  if (event.type === "dismiss") return { ...state, leaving: !!state.current };
  if (event.type === "resolve")
    return {
      ...state,
      next: state.next.filter((n) => n.id !== event.key),
      leaving: state.leaving || state.current?.id === event.key,
    };
  if (event.type === "removeProject") {
    return {
      ...state,
      next: state.next.filter((n) => !n.project),
      leaving: state.leaving || state.current?.project,
    };
  }
  const m = event.message;
  if (!state.current) return { current: m, next: [] };
  if (state.current.id === m.id && !state.leaving) {
    if (state.current.tone === m.tone && state.current.text === m.text) return state;
    return { ...state, leaving: true, next: [m, ...state.next.filter((n) => n.id !== m.id)] };
  }
  if (state.next.some((n) => n.id === m.id))
    return { ...state, next: state.next.map((n) => (n.id === m.id ? m : n)) };
  const next = m.project ? state.next.filter((n) => !n.project) : [...state.next];
  if (m.tone === "error" || m.tone === "warning") next.unshift(m);
  else next.push(m);
  return {
    ...state,
    next,
    leaving:
      state.leaving ||
      (m.project && state.current.project) ||
      (m.tone === "error" && state.current.tone === "success"),
  };
}

export function StudioToast({
  compact,
  project,
  close,
  onDismiss,
  onAction,
}: {
  compact: boolean;
  project?: StudioNotice;
  close: string;
  onDismiss: () => void;
  onAction: () => void;
}) {
  const [state, dispatch] = useReducer(update, { next: [] });
  const [target, setTarget] = useState<Element | null>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const [hover, setHover] = useState(false);
  const [touched, setTouched] = useState(false);
  const [focused, setFocused] = useState(false);
  const time = useRef({ id: "", remaining: 3000 });
  const entering = useEntering();
  const message = entering ? undefined : state.current;
  const queued = target?.tagName === "DIALOG" && target !== message?.modal;
  const duration =
    message?.tone === "progress" || message?.tone === "error" ? 0 : message?.action ? 14000 : 4200;
  const [covered, setCovered] = useState(false);
  useEffect(() => {
    const sync = () =>
      setCovered(
        document.hidden ||
          !!document.querySelector(".ds-page [popover]:popover-open:not(.ds-toast-anchor)"),
      );
    sync();
    document.addEventListener("toggle", sync, true);
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("toggle", sync, true);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  const paused = covered || queued || hover || focused || touched;
  const { text, tone, key, action } = project ?? {};
  useEffect(() => {
    if (text && tone)
      dispatch({ type: "show", message: { id: key ?? text, text, tone, action, project: true } });
    else dispatch({ type: "removeProject" });
  }, [text, tone, key, action]);
  useEffect(() => {
    const receive = (e: Event) => {
      const m = (e as CustomEvent<StudioNotice>).detail;
      if (!m.text && m.key) dispatch({ type: "resolve", key: m.key });
      else if (m.text)
        dispatch({
          type: "show",
          message: {
            ...m,
            modal:
              m.tone === "error"
                ? Array.from(document.querySelectorAll(".ds-page dialog:modal")).at(-1)
                : undefined,
            id: m.key ?? m.tone + ":" + m.text,
          },
        });
    };
    document.addEventListener(eventName, receive);
    return () => document.removeEventListener(eventName, receive);
  }, []);
  useLayoutEffect(() => {
    const root = document.querySelector(".ds-page");
    if (!root || !message) return;
    const sync = () => setTarget(Array.from(root.querySelectorAll("dialog:modal")).at(-1) ?? root);
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    return () => observer.disconnect();
  }, [message]);
  useLayoutEffect(() => {
    const host = anchor.current;
    if (queued || !host?.isConnected || !target?.isConnected || !message) return;
    host.showPopover?.();
    const center =
      document.querySelector<HTMLElement>(".ds-review-stage") ??
      document.querySelector<HTMLElement>(".ds-center");
    const header = document.querySelector(".ds-header");
    const nav = document.querySelector(".ds-upper-panels");
    const sync = () => {
      const vv = window.visualViewport;
      const left = vv?.offsetLeft ?? 0,
        top = vv?.offsetTop ?? 0;
      const width = vv?.width ?? innerWidth;
      const frame = center?.getBoundingClientRect();
      const a = compact || !frame?.width ? left : Math.max(left, frame.left);
      const b = compact || !frame?.width ? left + width : Math.min(left + width, frame.right);
      const bar = compact && nav?.getBoundingClientRect().height ? nav : header;
      const y = Math.max(top, bar?.getBoundingClientRect().bottom ?? top);
      host.style.left = a + "px";
      host.style.width = Math.max(0, b - a) + "px";
      let anchorY = y;
      if (target instanceof HTMLDialogElement) {
        const modal = target.getBoundingClientRect();
        const height = host.getBoundingClientRect().height;
        // Prefer even a tight fit above the dialog to covering its artwork.
        if (modal.top - top >= height)
          anchorY = Math.max(top, Math.min(anchorY, modal.top - height - 5));
        else if (top + (vv?.height ?? innerHeight) - modal.bottom >= height) anchorY = modal.bottom;
        else
          anchorY =
            target.querySelector(".ds-overlay-heading,header")?.getBoundingClientRect().bottom ??
            top;
      }
      host.style.top = `max(env(safe-area-inset-top), ${anchorY}px)`;
    };
    sync();
    const ro = new ResizeObserver(sync);
    for (const el of [host, target, center, header, nav]) if (el) ro.observe(el);
    window.addEventListener("resize", sync);
    window.visualViewport?.addEventListener("resize", sync);
    window.visualViewport?.addEventListener("scroll", sync);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", sync);
      window.visualViewport?.removeEventListener("resize", sync);
      window.visualViewport?.removeEventListener("scroll", sync);
    };
  }, [target, message, compact, queued]);
  useEffect(() => {
    if (!message || state.leaving || !duration || !target) return;
    if (time.current.id !== message.id) time.current = { id: message.id, remaining: duration };
    const track = card.current?.querySelector(".ds-notice-timer")?.getAnimations()[0];
    if (track) track.currentTime = duration - time.current.remaining;
    if (paused) return;
    const start = performance.now();
    const timer = setTimeout(() => {
      if (message.project && message.id === (key ?? text)) onDismiss();
      dispatch({ type: "dismiss" });
    }, time.current.remaining);
    return () => {
      clearTimeout(timer);
      time.current.remaining = Math.max(0, time.current.remaining - (performance.now() - start));
    };
  }, [message, state.leaving, paused, duration, target, key, text, onDismiss]);
  // Completing one exit and receiving an urgent notice can commit together.
  // The next card may already be leaving in its first rendered frame.
  useEffect(() => {
    if (entering && state.leaving && state.current) {
      dispatch({ type: "exited", message: state.current });
      return;
    }
    if (!state.leaving || !message) return;
    let active = true;
    const animations = (card.current?.getAnimations() ?? []).filter(
      (animation) =>
        animation instanceof CSSAnimation && animation.animationName === "ds-toast-exit",
    );
    Promise.allSettled(animations.map((a) => a.finished)).then(() => {
      if (active) {
        time.current = { id: "", remaining: 3000 };
        setTouched(false);
        setHover(false);
        setFocused(false);
        dispatch({ type: "exited", message });
      }
    });
    return () => {
      active = false;
    };
  }, [entering, state, message, target]);
  if (!target || !message || queued) return null;
  // A project question supersedes its progress notice. Moving an exiting
  // popover into the new modal briefly duplicates its Cancel control.
  if (message.project && target.classList.contains("ds-project-dialog")) return null;
  const inactive = !!state.leaving || (message.project && message.id !== (key ?? text));
  const dismiss = () => {
    if (message.project && message.id === (key ?? text)) onDismiss();
    dispatch({ type: "dismiss" });
  };
  return createPortal(
    <div
      ref={anchor}
      style={{ visibility: covered ? "hidden" : undefined }}
      className="ds-toast-anchor"
      popover="manual"
    >
      <aside
        key={message.id}
        ref={card}
        className="ds-project-notice"
        inert={inactive}
        aria-hidden={inactive || undefined}
        data-tone={message.tone}
        data-notice={message.id === "restored" ? "restored" : undefined}
        onPointerDown={(event) => {
          if (event.pointerType !== "mouse") {
            setTouched(true);
            (event.target as Element).setPointerCapture(event.pointerId);
          }
        }}
        onPointerCancel={() => setTouched(false)}
        onLostPointerCapture={() => setTouched(false)}
        onPointerUp={() => setTouched(false)}
        data-phase={state.leaving ? "leaving" : "visible"}
        onPointerEnter={(e) => {
          if (e.pointerType !== "touch") setHover(true);
        }}
        onPointerLeave={() => setHover(false)}
        onFocusCapture={() => setFocused(true)}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
        }}
      >
        {!!duration && (
          <i
            aria-hidden="true"
            className="ds-notice-timer"
            style={{
              animationDuration: duration + "ms",
              animationPlayState: paused ? "paused" : "running",
            }}
          />
        )}
        <StudioIcon
          name={
            message.tone === "info"
              ? "reset"
              : message.tone === "success"
                ? "check"
                : message.tone === "progress"
                  ? "modified"
                  : "notice"
          }
        />
        <span role={message.tone === "error" ? "alert" : "status"} aria-atomic="true">
          {message.text}
        </span>
        {message.action && (
          <button
            type="button"
            onClick={() => {
              if (message.project && message.id === (key ?? text)) onAction();
            }}
          >
            {message.action}
          </button>
        )}
        <button
          type="button"
          className="ds-dismiss"
          data-tooltip={close}
          aria-label={close}
          onClick={dismiss}
        >
          <StudioIcon name="closePreview" />
        </button>
      </aside>
    </div>,
    target,
  );
}
