import type { ViewMode, WorkspaceTheme } from "./types";

// A UI preference only. A cookie allows the server to paint the correct theme.
export const workspaceThemeKey = "onyx-studio-workspace-theme-v1";
export function parseWorkspaceTheme(value: string | undefined): WorkspaceTheme {
  return value === "light" || value === "dark" ? value : "main";
}

// Only an explicit viewpoint choice changes the preference. Transient changes
// from undo, placement and opening a design stay with that editing session.
export const workspaceViewKey = "onyx-studio-view-v1";
export function parseWorkspaceView(value: string | undefined): ViewMode {
  return value === "back" || value === "both" ? value : "front";
}
export function rememberView(view: ViewMode) {
  try {
    document.cookie = `${workspaceViewKey}=${view}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  } catch {
    // The current session remains usable when cookies are unavailable.
  }
}
