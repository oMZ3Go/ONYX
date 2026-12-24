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
    return value ? parseWorkspaceTheme(value) : (memory ?? "main");
  } catch {
    return memory ?? "main";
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
    // Change foreground and surface together. Enumerating every transition in
    // the tree here used to force a style flush on the critical input path.
    const page = root.current;
    if (!page) return;
    page.setAttribute("data-palette-change", "");
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => page.removeAttribute("data-palette-change"));
    });
    return () => {
      cancelAnimationFrame(frame);
      page.removeAttribute("data-palette-change");
    };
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
