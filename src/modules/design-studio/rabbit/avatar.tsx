import { orbit } from "./orbit";
import { useCallback, useLayoutEffect, useEffect, useEffectEvent, useRef, useState } from "react";
import type { ChatState, Viewer } from "../../../../vendor/onyx-v8/onyx";
import type { EditorController } from "../editor/controller";
import { followDesign } from "./texture";
export type Motion = { name: ChatState | "praise"; id: number };
type Props = {
  controller: EditorController;
  quality: string;
  front: number;
  motion: Motion;
  paused: boolean;
  hood: boolean;
  visible: boolean;
  teaching?: boolean;
};
function animate(view: Viewer, name: ChatState) {
  if (view.mode === "poster" || view.motion.paused) return;
  if (name === "answering" || name === "present" || name === "success") {
    view.setState("listening");
    view.play(name === "answering" ? "Answering" : name === "success" ? "Cheer" : "Present", {
      once: true,
      returnTo: "Waiting",
    });
  } else if (name !== "open") {
    view.setState(name);
    if (name === "listening" && view.motion.name !== "Waiting") view.play("Waiting");
  }
}
export function Avatar({
  controller,
  quality,
  motion,
  paused,
  hood,
  visible,
  front,
  teaching,
}: Props) {
  const node = useRef<HTMLDivElement>(null),
    live = useRef<Viewer | null>(null);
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
  const [collapsed, setCollapsed] = useState(false);
  const active = visible && inView && !hidden && !(teaching && collapsed);
  useLayoutEffect(() => {
    if (!teaching) return;
    const card = node.current!.closest(".ds-rabbit-wrap")?.querySelector<HTMLElement>(".ds-tour");
    if (!card) return;
    const update = () =>
      setCollapsed(card.dataset.small === "true" || card.dataset.menu === "true");
    const observer = new MutationObserver(update);
    observer.observe(card, { attributes: true, attributeFilter: ["data-small", "data-menu"] });
    update();
    return () => observer.disconnect();
  }, [teaching]);
  // The host survives transitions between chat and training. Pause the loop in place.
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

  const sync = useEffectEvent((view: Viewer) => {
    if (!visible) {
      queued.current = null;
      lastMotion.current = motion.id;
      view.setSpeechLevel(null);
      view.setGaze(null);
      view.setPaused(true);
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
    const freeze = paused || document.hidden || pinch.current;
    if (view.motion.paused !== freeze) view.setPaused(freeze);
    if (pinch.current) return;
    if (!paused && !document.hidden && lastMotion.current !== motion.id) {
      lastMotion.current = motion.id;
      if (motion.name === "praise") {
        react(view, "Cheer");
      } else if (!["Cheer", "HoodieChange"].includes(view.motion.name)) animate(view, motion.name);
    }
  });
  useEffect(() => {
    const el = node.current!;
    const lifetime = new AbortController();
    const signal = lifetime.signal;
    let failed = false;
    function fallback() {
      if (signal.aborted) return;
      failed = true;
      live.current?.dispose();
      live.current = null;
      el.dataset.ready = "false";
      setViewer("poster");
    }
    const timeout = window.setTimeout(fallback, 18000);
    async function load() {
      // Bundle the supplied source lazily so the avatar and hoodie share Three.
      const { mountRuntime } = await import("../../../../vendor/onyx-v8/src/onyx-embed.js");
      if (signal.aborted || failed) return;
      const view = await mountRuntime(el, {
        baseURL: new URL("/onyx/v8/", location.origin),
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
                const current = live.current;
                if (!signal.aborted && current) react(current, pending);
              });
            }
            el.dataset.hood = String(state.raised);
            el.dataset.paused = String(state.paused);
          }
        },
        onError: () => {},
      });
      clearTimeout(timeout);
      if (signal.aborted || failed) {
        view.dispose();
        return;
      }
      live.current = view;
      view.setSpeechLevel(null);
      view.setState("open");
      setViewer(view);
      sync(view);
    }
    void load().catch(fallback);
    const pressure = () => fallback();
    el.addEventListener("webglcontextlost", pressure, true);
    return () => {
      clearTimeout(timeout);
      el.removeEventListener("webglcontextlost", pressure, true);
      lifetime.abort();
      live.current?.dispose();
      live.current = null;
    };
  }, [lite, baseQuality, react]);
  useEffect(() => {
    const refresh = () => {
      if (live.current) sync(live.current);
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
    const view = live.current;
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
    if (!viewer || viewer === "poster") return;
    viewer.setFraming(teaching ? "guide" : "full");
    if (!teaching) return;
    const host = node.current!.closest<HTMLElement>(".ds-rabbit-wrap")!;
    let frame = 0,
      angle = 0;
    function direct() {
      if (!viewer || viewer === "poster") return;
      const side = host.dataset.facing === "right" ? 1 : host.dataset.facing === "left" ? -1 : 0;
      const from = angle,
        to = -side * 14;
      viewer.setGaze(side * 0.5, 0);
      cancelAnimationFrame(frame);
      const start = performance.now();
      const turnTo = (now: number) => {
        const t = paused ? 1 : Math.max(0, Math.min(1, (now - start) / 260));
        angle = to + (from - to) * (1 - t) ** 3;
        viewer.setAngle(angle);
        if (t < 1) frame = requestAnimationFrame(turnTo);
      };
      turnTo(start);
    }
    const observer = new MutationObserver(direct);
    observer.observe(host, { attributes: true, attributeFilter: ["data-facing"] });
    direct();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      viewer.setGaze(null);
      viewer.setAngle(0);
    };
  }, [viewer, teaching, paused]);
  useLayoutEffect(() => {
    const el = node.current!,
      view = live.current;
    if (!view || !visible || view.mode === "poster" || mode === "loading") return;
    return followDesign(el, controller, view, lite, () => react(view, "HoodieChange"));
  }, [mode, controller, lite, viewer, react, visible]);
  return (
    <div className="ds-fold-frame">
      <div className="ds-fold" data-viewer={mode} aria-hidden="true" ref={node} />
    </div>
  );
}
