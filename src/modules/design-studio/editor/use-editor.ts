"use client";

import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import type { StudioCatalog, ViewMode } from "../types";
import { createEditorProject } from "./migration";
import { EditorController } from "./controller";
import { projectId } from "./document";
import { installResources } from "../projects/active-resources";
import { sessionOf } from "../projects/project-session";

// Ordinary locale and page navigation retain the active editing session.
let session: EditorController | undefined;
let releaseSessionListeners: (() => void) | undefined;
function observeSession(controller: EditorController) {
  const { uploads } = controller;
  const end = (event: PageTransitionEvent) => {
    if (!event.persisted) {
      releaseSessionListeners?.();
      releaseSessionListeners = undefined;
      uploads.dispose();
      installResources(new Map());
      session = undefined;
    }
  };
  window.addEventListener("pagehide", end);
  return () => {
    sessionOf(controller).protectOnUnload(false);
    window.removeEventListener("pagehide", end);
  };
}
export function useEditor(
  catalog: StudioCatalog,
  productId: string,
  variantId: string,
  initialView: ViewMode = "front",
  practice?: EditorController,
) {
  const [live, setController] = useState(() => {
    if (
      typeof window !== "undefined" &&
      session?.getSnapshot().project.catalogRevision === catalog.revision &&
      session.getSnapshot().project.garment.productId === productId
    )
      return session;
    const created = new EditorController(
      createEditorProject(catalog, productId, variantId, {
        id: projectId(),
        now: new Date().toISOString(),
      }),
      catalog,
    );
    created.setView(initialView);
    if (typeof window !== "undefined") {
      releaseSessionListeners?.();
      releaseSessionListeners = undefined;
      session?.uploads.dispose();
      session = created;
    }
    return created;
  });
  const [serverSnapshot] = useState(() => live.getSnapshot());
  const controller = practice ?? live;
  // Recovery and saved projects always observe the installed session. Only
  // the displayed controller receives shortcuts, artwork gestures and Undo.
  const sourceState = useSyncExternalStore(live.subscribe, live.getSnapshot, () => serverSnapshot);
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    () => serverSnapshot,
  );
  useEffect(() => {
    if (session === controller && !releaseSessionListeners) {
      releaseSessionListeners = observeSession(controller);
    }
    let nudging: number | undefined;
    const key = (event: KeyboardEvent) => {
      if (
        document.querySelector(".ds-page[data-review=true]") ||
        controller.getSnapshot().editingText ||
        (event.target instanceof Element && event.target.closest("dialog[open]")) ||
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229 ||
        (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)))
      )
        return;
      if (event.key === "Escape") {
        controller.cancel();
        nudging = undefined;
        return;
      }
      const char = event.key.toLowerCase();
      const z = char === "z" || event.code === "KeyZ";
      const y = char === "y" || event.code === "KeyY";
      if ((event.ctrlKey || event.metaKey) && !event.altKey && (z || (y && !event.shiftKey))) {
        const redo = !z || event.shiftKey;
        const current = controller.getSnapshot();
        if (!controller.getGesture() && !(redo ? current.redoCount : current.undoCount)) return;
        event.preventDefault();
        nudging = undefined;
        controller.history(redo ? "redo" : "undo");
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "d") {
        event.preventDefault();
        controller.duplicate();
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        controller.remove();
        return;
      }
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
        event.key
      ];
      if (
        !delta ||
        (event.target instanceof HTMLElement &&
          event.target.closest("button:not(.ds-object-hit), [role=slider]"))
      )
        return;
      if (!nudging && controller.begin()) nudging = controller.getGesture()!.id;
      const gesture = controller.getGesture();
      if (!nudging || !gesture || nudging !== gesture.id) return;
      event.preventDefault();
      const transforms = controller.getSnapshot().transient;
      controller.preview(
        Object.fromEntries(
          Object.entries(gesture.before).map(([id, original]) => {
            const t = transforms[id] ?? original;
            return [
              id,
              {
                ...t,
                centerX: t.centerX + delta[0]! * (event.shiftKey ? 10 : 1),
                centerY: t.centerY + delta[1]! * (event.shiftKey ? 10 : 1),
              },
            ];
          }),
        ),
      );
    };
    const up = (event: KeyboardEvent) => {
      if (nudging && event.key.startsWith("Arrow")) {
        const id = nudging;
        nudging = undefined;
        controller.finish(id);
      }
    };
    const cancel = () => {
      nudging = undefined;
      controller.cancel();
    };
    const hidden = () => {
      if (document.hidden) cancel();
    };
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      cancel();
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [controller]);
  const install = useCallback((next: EditorController, resources: ReadonlyMap<string, Blob>) => {
    releaseSessionListeners?.();
    releaseSessionListeners = undefined;
    session?.uploads.dispose();
    installResources(resources);
    session = next;
    setController(next);
  }, []);
  return {
    controller,
    state,
    catalog,
    install,
    source: { controller: live, state: sourceState, catalog, install },
  };
}
export type Editor = Omit<ReturnType<typeof useEditor>, "install" | "source">;
export const InspectSelection = createContext<(() => void) | undefined>(undefined);
export const useInspectSelection = () => useContext(InspectSelection);
