import { orbit } from "./orbit";
import { useCallback, useLayoutEffect, useEffect, useEffectEvent, useRef, useState } from "react";
import type { Chat, ChatState, Viewer } from "../../../../vendor/onyx-v8/onyx";
import type { EditorController } from "../editor/controller";
import { followDesign } from "./texture";
type Fold = typeof import("../../../../vendor/onyx-v8/onyx");
export type Motion = { name: ChatState | "praise"; id: number };
type Props = {
  controller: EditorController;
  quality: string;
  front: number;
  motion: Motion;
  paused: boolean;
  hood: boolean;
  visible: boolean;
};
function animate(chat: Chat, view: Viewer, name: ChatState) {
  if (view.mode === "poster" || view.motion.paused) return;
  if (name === "answering" || name === "present" || name === "success") {
    chat.setState("listening");
    view.play(name === "answering" ? "Answering" : name === "success" ? "Cheer" : "Present", {
      once: true,
      returnTo: "Waiting",
    });
  } else if (name !== "open") {
    chat.setState(name);
    if (name === "listening" && view.motion.name !== "Waiting") view.play("Waiting");
  }
}
export function Avatar({ controller, quality, motion, paused, hood, visible, front }: Props) {
  const node = useRef<HTMLDivElement>(null),
    chat = useRef<Chat | null>(null);
  const [viewer, setViewer] = useState<Viewer | "poster">();
  const mode = viewer === "poster" ? "poster" : (viewer?.mode ?? "loading");
  const [lite] = useState(() => {
    const hints = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean };
    };
    return (
      quality === "low" ||
      innerWidth <= 820 ||
      matchMedia("(pointer:coarse)").matches ||
      navigator.hardwareConcurrency <= 4 ||
      (hints.deviceMemory ?? 8) <= 4 ||
      !!hints.connection?.saveData
    );
  });
  const [baseQuality] = useState(quality);

  const turn = useRef<ReturnType<typeof orbit> | null>(null);

  const pinch = useRef(false);
  const [inView, setInView] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const active = visible && inView && !hidden;
  const mounted = visible && (active || !!viewer);
  useLayoutEffect(() => {
    const seen = new IntersectionObserver(([entry]) => setInView(!!entry?.isIntersecting));
    seen.observe(node.current!.parentElement!);
    const changed = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", changed);
    return () => {
      seen.disconnect();
      document.removeEventListener("visibilitychange", changed);
    };
  }, []);
  const lastMotion = useRef<number>(-1);
  // Let a clothing reaction finish before cheering (and vice versa).
  // Ordinary typing and answer clips never interrupt either reaction.
  const queued = useRef<"Cheer" | "HoodieChange" | null>(null);
  const react = useCallback((view: Viewer, clip: "Cheer" | "HoodieChange") => {
    if (view.mode === "poster" || view.motion.paused || document.hidden) return;
    const current = view.motion.name;
    if (current === "Cheer" || current === "HoodieChange") {
      if (current !== clip) queued.current = clip;
      return;
    }
    view.play(clip, { once: true, returnTo: "Waiting", fade: 0.18 });
  }, []);

  const sync = useEffectEvent((api: Chat, view: Viewer) => {
    if (!visible) {
      queued.current = null;
      lastMotion.current = motion.id;
      api.close();
      return;
    }
    if (view.mode === "poster") return;
    if (!active) {
      queued.current = null;
      lastMotion.current = motion.id;
      pinch.current = false;
      view.setPaused(true);
      return;
    }
    if (view.motion.raised !== hood) {
      view.setHood(hood);
      if (paused) view.motion.seek(1);
    }
    view.setPaused(paused || document.hidden || pinch.current);
    if (pinch.current) return;
    if (!paused && !document.hidden && lastMotion.current !== motion.id) {
      lastMotion.current = motion.id;
      if (motion.name === "praise") {
        react(view, "Cheer");
      } else if (!["Cheer", "HoodieChange"].includes(view.motion.name))
        animate(api, view, motion.name);
    }
  });
  useEffect(() => {
    const el = node.current!;
    const lifetime = new AbortController();
    const signal = lifetime.signal;
    const source = "/onyx/v8/onyx.js";
    let failed = false;
    function fallback() {
      if (signal.aborted) return;
      failed = true;
      chat.current?.dispose();
      chat.current = null;
      el.dataset.ready = "false";
      setViewer("poster");
    }
    const timeout = window.setTimeout(fallback, 18000);
    async function load() {
      const fold: Fold = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ source);
      if (signal.aborted || failed) return;
      const api = fold.createOnyxChat(el, {
        framing: "full",
        interactive: true,
        logo: false,
        observe: false,
        lite,
        paused:
          matchMedia("(prefers-reduced-motion: reduce)").matches ||
          document.documentElement.dataset.motionPaused === "true",
        fps: baseQuality === "low" ? 18 : lite ? 24 : 30,
        pixelRatio: lite ? 1.2 : 1.55,
        signal,
        onState: (state) => {
          if (!signal.aborted) {
            if (
              el.dataset.clip !== state.name &&
              (state.name === "Cheer" || state.name === "HoodieChange")
            ) {
              const key = state.name === "Cheer" ? "cheers" : "changes";
              el.dataset[key] = String(1 + Number(el.dataset[key] || 0));
            }
            el.dataset.clip = state.name;
            if (state.paused) queued.current = null;
            if (queued.current && state.name === "Waiting") {
              const pending = queued.current;
              queued.current = null;
              queueMicrotask(() => {
                const current = chat.current?.view;
                if (!signal.aborted && current) react(current, pending);
              });
            }
            el.dataset.hood = String(state.raised);
            el.dataset.paused = String(state.paused);
          }
        },
        onError: () => {},
      });
      chat.current = api;
      const view = await api.open();
      clearTimeout(timeout);
      if (signal.aborted || !view || chat.current !== api) return;
      setViewer(view);
      sync(api, view);
    }
    if (mounted) void load().catch(fallback);
    else clearTimeout(timeout);
    const pressure = () => fallback();
    el.addEventListener("webglcontextlost", pressure, true);
    return () => {
      clearTimeout(timeout);
      el.removeEventListener("webglcontextlost", pressure, true);
      chat.current?.close();
      lifetime.abort();
      chat.current?.dispose();
      chat.current = null;
    };
  }, [lite, baseQuality, mounted, react]);
  useEffect(() => {
    const api = chat.current;
    if (!api) return;
    const refresh = () => {
      if (api.view) sync(api, api.view);
    };
    refresh();

    const pauseOnPinch = (e: Event) => {
      pinch.current = !!(e as CustomEvent<boolean>).detail;
      refresh();
    };

    document.addEventListener("onyx-camera-gesture", pauseOnPinch);
    return () => {
      document.removeEventListener("onyx-camera-gesture", pauseOnPinch);
    };
  }, [motion, paused, hood, active, mode]);
  useEffect(() => {
    const view = chat.current?.view;
    if (!view || view.mode === "poster" || !active) return;
    const controls = orbit(node.current!, view);
    turn.current = controls;
    return () => {
      controls.dispose();
      turn.current = null;
    };
  }, [viewer, active]);
  useEffect(() => turn.current?.front(paused), [front, paused]);

  useLayoutEffect(() => {
    const el = node.current!,
      view = chat.current?.view;
    el.dataset.ready = "false";
    if (!active || !view || view.mode === "poster" || mode === "loading") return;
    return followDesign(el, controller, view, lite, () => react(view, "HoodieChange"));
  }, [active, mode, controller, lite, viewer, react]);
  return (
    <div className="ds-fold-frame">
      <div className="ds-fold" data-viewer={mode} aria-hidden="true" ref={node} />
    </div>
  );
}
