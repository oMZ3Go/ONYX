"use client";

import { useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { parseWorkspaceTheme, workspaceThemeKey } from "./preferences";
import type { WorkspaceTheme } from "./types";

const eventName = "onyx-workspace-theme";
let memory: WorkspaceTheme | undefined;
function subscribe(callback: () => void) {
  window.addEventListener(eventName, callback);
  window.addEventListener("pageshow", callback);
  return () => {
    window.removeEventListener(eventName, callback);
    window.removeEventListener("pageshow", callback);
  };
}
function snapshot() {
  try {
    const value = document.cookie
      .split("; ")
      .find((item) => item.startsWith(`${workspaceThemeKey}=`))
      ?.split("=")[1];
    return value ? parseWorkspaceTheme(value) : (memory ?? "dark");
  } catch {
    return memory ?? "dark";
  }
}
export function useWorkspaceTheme(
  initialTheme: WorkspaceTheme,
  root: RefObject<HTMLElement | null>,
) {
  const theme = useSyncExternalStore(subscribe, snapshot, () => initialTheme);
  const previous = useRef(theme);
  useLayoutEffect(() => {
    if (previous.current === theme) return;
    previous.current = theme;
    // Interpolating opposite foreground and background palettes crosses equal
    // luminance. Apply both before paint while preserving unrelated motion.
    for (const animation of root.current?.getAnimations({ subtree: true }) ?? []) {
      if (!(animation instanceof CSSTransition)) continue;
      const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
      if (animation.transitionProperty.endsWith("color") || target?.matches(".ds-environment")) {
        animation.finish();
      }
    }
  }, [root, theme]);
  const setTheme = (next: WorkspaceTheme) => {
    memory = next;
    try {
      document.cookie = `${workspaceThemeKey}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    } catch {
      // Storage restrictions must not prevent changing the current workspace.
    }
    window.dispatchEvent(new Event(eventName));
  };
  return [theme, setTheme] as const;
}
