"use client";

import { useEffect } from "react";

const idleDelay = 160;

// Only mounted during an active native scroll burst. The indicator lives above
// clipping and modal surfaces without entering their tab or pointer order.
function overlayFor(owner: HTMLElement) {
  if (!owner.closest(".ds-page") || owner.scrollHeight <= owner.clientHeight) return;
  const style = getComputedStyle(owner);
  if (style.getPropertyValue("--onyx-overlay-track").trim() !== "1") return;
  const rail = document.createElement("div");
  rail.className = "onyx-scroll-indicator";
  rail.setAttribute("aria-hidden", "true");
  rail.style.setProperty("--onyx-indicator-ink", style.getPropertyValue("--onyx-scroll-ink"));
  const rtl = style.direction === "rtl";
  rail.popover = "manual";
  document.body.append(rail);
  rail.showPopover?.();
  let frame = 0;
  const draw = () => {
    frame = 0;
    const rect = owner.getBoundingClientRect();
    const track = owner.clientHeight - 8;
    const range = owner.scrollHeight - owner.clientHeight;
    if (!owner.isConnected || track <= 0 || range <= 0) {
      rail.remove();
      return;
    }
    const length = Math.min(track, Math.max(22, (track * owner.clientHeight) / owner.scrollHeight));
    const y =
      rect.top +
      owner.clientTop +
      4 +
      (track - length) * Math.min(1, Math.max(0, owner.scrollTop / range));
    rail.style.height = length + "px";
    rail.style.transform = `translate(${rtl ? rect.left + 2 : rect.right - 5}px,${y}px)`;
  };
  draw();
  return {
    move() {
      if (!frame) frame = requestAnimationFrame(draw);
    },
    end(fade: boolean) {
      cancelAnimationFrame(frame);
      if (!fade || !rail.isConnected) {
        rail.remove();
        return;
      }
      const animation = rail.animate([{ opacity: 0.85 }, { opacity: 0 }], {
        duration: 150,
        easing: "ease-out",
      });
      animation.onfinish = animation.oncancel = () => rail.remove();
    },
  };
}

export function NativeScrollActivity() {
  useEffect(() => {
    const root = document.documentElement;
    // Classic scrollbars reserve space. Match the platform's existing thin
    // gutter before replacing its arrows. Overlay devices keep their OS track.
    {
      const probe = document.createElement("div");
      probe.style.cssText =
        "position:fixed;visibility:hidden;contain:strict;width:100px;height:100px;overflow:scroll;scrollbar-width:thin";
      document.body.append(probe);
      const gutter = probe.offsetWidth - probe.clientWidth;
      probe.remove();
      if (gutter > 0) {
        root.style.setProperty("--onyx-scroll-gutter", `${gutter}px`);
        root.dataset.scrollGutter = "classic";
      } else root.dataset.scrollGutter = "overlay";
    }

    const active = new Map<
      HTMLElement,
      { last: number; timer: number; overlay: ReturnType<typeof overlayFor> }
    >();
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
        current.overlay?.move();
        return;
      }
      fades.get(owner)?.cancel();
      owner.dataset.scrollActivity = "scrolling";
      const burst = { last: now, timer: 0, overlay: overlayFor(owner) };
      const settle = () => {
        const remaining = idleDelay - (performance.now() - burst.last);
        if (owner.isConnected && remaining > 1) {
          burst.timer = window.setTimeout(settle, remaining);
          return;
        }
        active.delete(owner);
        owner.dataset.scrollActivity = "idle";
        burst.overlay?.end(canFade());
        if (!burst.overlay && owner.isConnected && canFade()) {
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
        burst.overlay?.end(false);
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
