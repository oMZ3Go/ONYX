// Adapted from the supplied ONYX Rabbit V6.1 host contract.
/**
 * UI-side port for ONYX. Feed it ONLY checked rabbit decisions. Never pass a raw
 * provider tool call. No React, canvas, storage, network or executable selectors.
 * Imports contain no server code; the surrounding site owns all actual operations.
 */
export type Side = "front" | "back";
export type View = Side | "both";
export type Tab =
  "artwork" | "upload" | "shapes" | "text" | "saved" | "layers" | "properties" | "closed" | "sizes";
export type History = "save" | "restore" | "undo" | "redo";
export type Edit = Readonly<{
  color?: "black" | "blue" | "white";
  art?: "crown" | "dragon" | "star" | "none";
  artSide?: Side;
  text?: string;
  textSide?: Side;
  bold?: boolean;
  size?: "small" | "normal" | "large";
  view?: View;
}>;
export type Intent =
  | { kind: "open"; tab: Tab }
  | { kind: "view"; view: View }
  | { kind: "history"; action: History }
  | { kind: "edit"; changes: Edit };
export type Frame = Readonly<{
  // Host-provided opaque monotonic epoch or stable key. It MUST change on
  // document identity/revision, active side, variant, selection or history change.
  token: string;
  activeSide: Side;
  busy: boolean;
}>;
export type Outcome = Readonly<{
  ok: boolean;
  code:
    | "done"
    | "unsupported"
    | "stale"
    | "invalid"
    | "busy"
    | "failed"
    | "cancelled"
    | "confirm"
    | "preview";
}>;
export interface Host {
  frame(): Frame;
  // Check every operation against actual catalog, selection, rights and locks.
  supports(intent: Intent, frame: Frame): boolean;
  // Recheck the expected frame at commit, do one atomic operation, verify before returning.
  run(intent: Intent, expected: Frame): boolean | Promise<boolean>;
}
const whitelist: Record<string, readonly string[]> = {
  color: ["black", "blue", "white"],
  view: ["front", "back", "both"],
  art: ["crown", "dragon", "star", "none"],
  artSide: ["front", "back"],
  textSide: ["front", "back"],
  history: ["save", "restore", "undo", "redo"],
  size: ["small", "normal", "large"],
  panel: ["art", "upload", "shapes", "text", "saved", "properties", "layers", "closed", "sizes"],
};
export function decodeAction(raw: unknown, side: Side): Intent | null {
  if (
    !raw ||
    typeof raw !== "object" ||
    Array.isArray(raw) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(raw))
  )
    return null;
  const keys = Object.keys(raw);
  if (!keys.length) return null;
  for (const key of keys) {
    const value = (raw as Record<string, unknown>)[key];
    if (key === "text") {
      if (
        typeof value !== "string" ||
        !value.trim() ||
        [...value].length > 36 ||
        /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value)
      )
        return null;
    } else if (key === "bold") {
      if (typeof value !== "boolean") return null;
    } else if (
      !Object.hasOwn(whitelist, key) ||
      typeof value !== "string" ||
      !whitelist[key]!.includes(value)
    )
      return null;
  }
  const a = raw as Edit & { history?: History; panel?: Tab | "art" };
  if (a.history) return keys.length === 1 ? { kind: "history", action: a.history } : null;
  if (a.panel)
    return keys.length === 1
      ? { kind: "open", tab: a.panel === "art" ? "artwork" : a.panel }
      : null;
  if (a.view && keys.length === 1) return { kind: "view", view: a.view };
  if ((a.artSide && !a.art) || (a.textSide && !a.text && a.bold === undefined)) return null;
  const target = a.view && a.view !== "both" ? a.view : side;
  return {
    kind: "edit",
    changes: Object.freeze({
      ...a,
      ...(a.art ? { artSide: a.artSide ?? target } : {}),
      ...(a.text || a.bold !== undefined ? { textSide: a.textSide ?? target } : {}),
    }),
  };
}
type Pending = { intent: Intent; frame: Frame; mode: "confirm" | "preview" };
export function createStudioBridge(host: Host) {
  let pending: Pending | undefined;
  let running = false;
  const result = (code: Outcome["code"]): Outcome => ({ ok: code === "done", code });
  function ready(p: Pending): Outcome | null {
    const now = host.frame();
    if (now.busy || running) return result("busy");
    if (!p.frame.token || now.token !== p.frame.token || now.activeSide !== p.frame.activeSide)
      return result("stale");
    if (!host.supports(p.intent, now)) return result("unsupported");
    return null;
  }
  async function commit(p: Pending): Promise<Outcome> {
    try {
      const block = ready(p);
      if (block) return block;
      running = true;
      try {
        return result((await host.run(p.intent, p.frame)) === true ? "done" : "failed");
      } finally {
        running = false;
      }
    } catch {
      return result("failed");
    }
  }
  return {
    /** Capture before the model request. Never take the initial frame on response. */
    capture: (): Frame => Object.freeze({ ...host.frame() }),
    async submit(raw: unknown, frame: Frame, source: "local" | "suggested"): Promise<Outcome> {
      if (running) return result("busy");
      if (!["local", "suggested"].includes(source)) return result("invalid");
      const value = decodeAction(raw, frame.activeSide);
      if (!value) return result("invalid");
      if (source === "suggested" && value.kind !== "edit") return result("invalid");
      const confirm =
        (value.kind === "history" && value.action === "restore") ||
        (value.kind === "edit" && value.changes.art === "none");
      const p: Pending = {
        intent: Object.freeze(value),
        frame: Object.freeze({ ...frame }),
        mode: confirm ? "confirm" : "preview",
      };
      try {
        const block = ready(p);
        if (block) return block;
      } catch {
        return result("failed");
      }
      if (confirm || source === "suggested") {
        pending = p;
        return result(p.mode);
      }
      return commit(p);
    },
    peek: () => pending?.intent,
    cancel() {
      pending = undefined;
      return result("cancelled");
    },
    accept() {
      const p = pending;
      pending = undefined;
      return p ? commit(p) : Promise.resolve(result("invalid"));
    },
  };
}
