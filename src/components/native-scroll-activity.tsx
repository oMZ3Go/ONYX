"use client";

import { useEffect } from "react";

const idleDelay = 160;

export function NativeScrollActivity() {
  useEffect(() => {
    const root = document.documentElement;
    // Classic scrollbars reserve space. Match the platform's existing thin
    // gutter before replacing its arrows. Overlay devices keep their OS track.
    if (CSS.supports("selector(::-webkit-scrollbar)")) {
      const probe = document.createElement("div");
      probe.style.cssText =
        "position:fixed;visibility:hidden;contain:strict;width:100px;height:100px;overflow:scroll;scrollbar-width:thin";
      document.body.append(probe);
      const gutter = probe.offsetWidth - probe.clientWidth;
      probe.remove();
      if (gutter > 0) {
        root.style.setProperty("--onyx-scroll-gutter", `${gutter}px`);
        root.dataset.scrollGutter = "classic";
      }
    }

    const active = new Map<HTMLElement, { last: number; timer: number }>();
    const fades = new Map<HTMLElement, Animation>();
    const motion = matchMedia("(prefers-reduced-motion: no-preference) and (forced-colors: none)");
    const canFade = () => motion.matches && root.dataset.motionPaused !== "true";
    function motionChanged() {
      if (!canFade()) {
        for (const fade of fades.values()) fade.cancel();
      }
    }

    function onScroll(event: Event) {
      const owner = event.target === document ? root : event.target;
      if (!(owner instanceof HTMLElement)) return;
      const now = performance.now();
      const current = active.get(owner);
      if (current) {
        current.last = now;
        return;
      }
      fades.get(owner)?.cancel();
      owner.dataset.scrollActivity = "scrolling";
      const burst = { last: now, timer: 0 };
      const settle = () => {
        const remaining = idleDelay - (performance.now() - burst.last);
        if (owner.isConnected && remaining > 1) {
          burst.timer = window.setTimeout(settle, remaining);
          return;
        }
        active.delete(owner);
        owner.dataset.scrollActivity = "idle";
        if (owner.isConnected && canFade()) {
          const fade = owner.animate(
            [
              { "--onyx-scroll-thumb": "var(--onyx-scroll-ink)" },
              { "--onyx-scroll-thumb": "transparent" },
            ],
            { duration: 160, easing: "ease-out" },
          );
          fades.set(owner, fade);
          const clear = () => {
            if (fades.get(owner) === fade) fades.delete(owner);
          };
          fade.onfinish = clear;
          fade.oncancel = clear;
        }
      };
      active.set(owner, burst);
      burst.timer = window.setTimeout(settle, idleDelay);
    }

    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    document.addEventListener("onyx-motion-change", motionChanged);
    motion.addEventListener("change", motionChanged);
    return () => {
      document.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("onyx-motion-change", motionChanged);
      motion.removeEventListener("change", motionChanged);
      for (const [owner, burst] of active) {
        window.clearTimeout(burst.timer);
        delete owner.dataset.scrollActivity;
      }
      for (const fade of fades.values()) fade.cancel();
      delete root.dataset.scrollGutter;
      root.style.removeProperty("--onyx-scroll-gutter");
    };
  }, []);
  return null;
}
