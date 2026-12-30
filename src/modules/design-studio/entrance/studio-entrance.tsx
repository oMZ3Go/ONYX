"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  parseWorkspaceTheme,
  workspaceThemeKey,
  workspaceViewKey,
  parseWorkspaceView,
} from "../preferences";
import { pagePaint } from "./paint";
import { setEntering } from "./gate";
import "./entrance.css";

function cookie(name: string) {
  return document.cookie
    .split("; ")
    .find((s) => s.startsWith(name + "="))
    ?.slice(name.length + 1);
}
function prepare() {
  const view = parseWorkspaceView(cookie(workspaceViewKey));
  const images = (view === "both" ? ["front", "back"] : [view]).map((side) => {
    const image = new Image();
    image.src = "/images/design-studio/hoodies/fleece-v2/" + side + "-black.svg";
    return image.decode();
  });
  return Promise.all([import("../editor/editor-surface"), ...images]);
}

function transition(element: HTMLDivElement, url: string, navigate: () => void) {
  const life = new AbortController(),
    { signal } = life,
    host = element.querySelector<HTMLDivElement>(".onyx-brush")!;
  const paint = pagePaint(element.querySelector<HTMLCanvasElement>(".onyx-page-paint")!);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const origin = location.pathname;
  const reduced = () => motion.matches || document.documentElement.dataset.motionPaused === "true";
  let phase = "cover",
    position = 0,
    speed = 1,
    warm = false,
    painted = false,
    decoding = false,
    staticLogo = reduced(),
    raf = 0,
    previous = 0;
  let play: ((position: number) => void) | undefined;
  let player: AbortController | undefined;
  const mark = (next: string) => {
    phase = element.dataset.phase = next;
    performance.mark("onyx:" + next);
  };
  const show = () => {
    if (element.showPopover) {
      if (element.hidePopover && element.matches(":popover-open")) element.hidePopover();
      element.showPopover();
    } else element.removeAttribute("popover");
  };
  const reset = () => {
    if (signal.aborted) return;
    life.abort();
    player?.abort();
    cancelAnimationFrame(raf);
    setEntering(false);
    element.style.removeProperty("--loaded");
    if (element.hidePopover && element.matches(":popover-open")) element.hidePopover();
    element.hidden = true;
    delete element.dataset.phase;
    delete element.dataset.static;
    delete element.dataset.frame;
    delete element.dataset.prepared;
    if (
      location.pathname === url &&
      !document.querySelector("dialog:modal") &&
      document.activeElement === document.body
    ) {
      const el = document.querySelector<HTMLElement>(".ds-page");
      if (el) {
        el.tabIndex = -1;
        el.focus({ preventScroll: true });
      }
    }
  };
  const finish = () => {
    performance.mark("onyx:removed");
    reset();
  };
  function delay(ms: number, action: () => void) {
    const timer = window.setTimeout(() => {
      if (!signal.aborted) action();
    }, ms);
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  }
  function fallback() {
    if (signal.aborted) return;
    player?.abort();
    play = undefined;
    element.dataset.static = "true";
    staticLogo = true;
  }
  function palette() {
    const theme = parseWorkspaceTheme(
      document.querySelector<HTMLElement>(".ds-page")?.dataset.theme ?? cookie(workspaceThemeKey),
    );
    if (element.dataset.theme === theme && (player || staticLogo)) return;
    element.dataset.theme = theme;
    if (staticLogo) return;
    player?.abort();
    play = undefined;
    const load = (player = new AbortController());
    import("./player")
      .then((m) => m.makePlayer(host, theme, load.signal))
      .then((draw) => {
        if (!load.signal.aborted) {
          play = draw;
          draw(position);
        }
      })
      .catch(() => {
        if (!load.signal.aborted) fallback();
      });
    delay(4200, () => {
      if (!load.signal.aborted && !play) fallback();
    });
  }
  function inspect() {
    if (decoding || painted || location.pathname !== url) return;
    const root = document.querySelector(".ds-page");
    const surfaces = root?.querySelectorAll(".ds-garments [data-editor-side] canvas");
    const clothes = Array.from(
      root?.querySelectorAll<HTMLImageElement>(".ds-garments .ds-garment-image > img") ?? [],
    );
    if (root?.matches('[data-restoring="true"]')) return;
    if (!root?.querySelector(".ds-viewport[data-max-zoom]") || !clothes.length || !surfaces?.length)
      return;
    if (surfaces.length < clothes.length) return;
    decoding = true;
    Promise.all(clothes.map((img) => img.decode())).then(
      () => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (signal.aborted) return;
            if (!root.isConnected || clothes.some((img) => !img.isConnected || !img.naturalWidth)) {
              decoding = false;
              return;
            }
            painted = true;
            performance.mark("onyx:painted");
          }),
        );
      },
      () => {
        decoding = false;
      },
    );
  }
  let loaded = 0;
  const advance = (next: number) => {
    if (next <= loaded) return;
    loaded = next;
    element.style.setProperty("--loaded", String(next));
  };
  let holdAt = 0,
    started = 0;
  function tick(now: number) {
    if (signal.aborted) return;
    const dt = Math.max(0, Math.min(64, now - (previous || now)));
    previous = now;
    if (!staticLogo && reduced()) fallback();
    if (phase === "cover") {
      const p = reduced() ? 1 : Math.min(1, (now - started) / 275);
      paint(Math.max(0, p));
      if (p < 1 || !(staticLogo || play)) {
        raf = requestAnimationFrame(tick);
        return;
      }
      advance(warm ? 0.48 : 0.24);
      mark("intro");
      if (staticLogo) fallback();
    }
    if (phase === "intro") {
      speed += ((warm ? 3.65 : 1) - speed) * (1 - Math.exp(-dt / 110));
      if (warm) advance(0.48);
      if (staticLogo) position = 180;
      else if (play) position = Math.min(180, position + dt * 0.06 * speed);
      if (position === 180) {
        advance(0.66);
        mark("logo");
        holdAt = now;
      }
    } else if (phase === "logo" && now > holdAt) {
      mark("navigate");
      navigate();
    } else if (phase === "navigate") {
      if (location.pathname === url) advance(0.81);
      inspect();
      if (painted) {
        advance(1);
        holdAt = now;
        mark("hold");
      }
    } else if (phase === "hold" && now - holdAt >= (reduced() ? 20 : 260)) {
      mark("exit");
      position = 240;
    } else if (phase === "exit") {
      if (staticLogo) position = 329;
      else if (play) position = Math.min(329, position + dt * 0.06 * (warm ? 2.85 : 1.7));
      if (position >= 329) {
        mark("uncover");
        holdAt = now;
      }
    }
    if (phase !== "cover") {
      try {
        play?.(position);
      } catch {
        fallback();
      }
      element.dataset.frame = String(Math.floor(position));
    }
    if (phase === "uncover") {
      const p = reduced() ? 1 : Math.min(1, (now - holdAt) / 285);
      paint(1 - p);
      if (p === 1) {
        finish();
        return;
      }
    }
    raf = requestAnimationFrame(tick);
  }
  function back() {
    if (location.pathname === origin || location.pathname !== url) reset();
  }
  function fail() {
    if (phase === "intro" || phase === "logo") {
      fallback();
      return;
    }
    if (!painted) {
      mark("recovery");
      cancelAnimationFrame(raf);
      if (
        location.pathname === url &&
        document.querySelector(".ds-page,.ds-unavailable,.ds-render-error")
      )
        return finish();
      reset();
      if (location.pathname === origin) location.assign(url);
    }
  }
  element.hidden = false;
  mark("cover");
  setEntering(true);
  show();
  palette();
  paint(reduced() ? 1 : 0);
  const observer = new MutationObserver((records) => {
    if (
      records.some(
        (r) => r.attributeName === "open" && (r.target as Element).matches("dialog[open]"),
      )
    )
      show();
    palette();
  });
  observer.observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ["open", "data-theme"],
  });
  signal.addEventListener("abort", () => observer.disconnect());
  window.addEventListener("popstate", back, { signal });
  window.addEventListener("pagehide", reset, { signal });
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.key.startsWith("F")) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      if (event.key === "Escape" && location.pathname === origin && phase !== "navigate") reset();
    },
    { signal, capture: true },
  );
  const block = (event: Event) => {
    event.stopImmediatePropagation();
    event.preventDefault();
  };
  for (const type of ["pointerdown", "click", "wheel", "touchstart"])
    window.addEventListener(type, block, { capture: true, passive: false, signal });
  void prepare().then(
    () => {
      if (!signal.aborted) {
        warm = true;
        element.dataset.prepared = "true";
        performance.mark("onyx:prepared");
      }
    },
    () => {},
  );
  started = performance.now();
  raf = requestAnimationFrame(tick);
  delay(18000, fail);
  delay(24000, finish);
  return reset;
}
export function StudioEntrance({ locale }: { locale: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    const element = ref.current!;
    const destination = "/" + locale + "/design-studio";
    const prime = (e: Event) => {
      if (
        location.pathname !== "/" + locale ||
        !(e.target instanceof Element) ||
        e.target.closest("a")?.pathname !== destination
      )
        return;
      router.prefetch(destination);
      void import("./player").catch(() => {});
      void prepare().catch(() => {});
    };
    const activate = (e: MouseEvent) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.altKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.metaKey ||
        location.pathname !== "/" + locale
      )
        return;
      const link = e.target instanceof Element ? e.target.closest("a") : null;
      if (
        !link ||
        link.hasAttribute("download") ||
        (link.target && link.target !== "_self") ||
        link.origin !== location.origin ||
        link.pathname !== destination
      )
        return;
      e.preventDefault();
      if (!element.hidden) return;
      const href = link.pathname + link.search + link.hash;
      router.prefetch(href);
      cleanup = transition(element, destination, () => router.push(href));
    };
    element.dataset.attached = "true";
    for (const ev of ["pointerenter", "focusin"]) document.addEventListener(ev, prime, true);
    document.addEventListener("click", activate, true);
    return () => {
      delete element.dataset.attached;
      for (const ev of ["pointerenter", "focusin"]) document.removeEventListener(ev, prime, true);
      document.removeEventListener("click", activate, true);
      cleanup?.();
    };
  }, [locale, router]);
  return (
    <div
      ref={ref}
      className="onyx-entrance"
      role="status"
      aria-label={locale === "ar" ? "جارٍ فتح الاستوديو" : "Opening Studio"}
      hidden
      popover="manual"
    >
      <canvas className="onyx-page-paint" aria-hidden />
      <div className="onyx-brush" dir="ltr" />
      <span className="onyx-still" aria-hidden />
      <span className="onyx-load-track" aria-hidden>
        <span />
      </span>
    </div>
  );
}
