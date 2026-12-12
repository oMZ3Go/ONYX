"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { useEditor } from "../editor/use-editor";
import type { ViewMode, SaveState, LocalizedStudioProps } from "../types";
import { createEditorProject } from "../editor/migration";
import { projectId } from "../editor/document";
import { activeResources } from "./active-resources";
import { projectCopy } from "./project-copy";
import type { ProjectAnswer, ProjectQuestion } from "./project-dialog";
import { projectRepository as db, type DraftSummary } from "./project-repository";
import {
  editableSignature,
  prepareProject,
  sessionOf,
  type ProjectSession,
} from "./project-session";
import { captureProject, type ProjectContent, type ProjectSummary } from "./project-types";

function issue(error: unknown) {
  return typeof error === "object" && error && "code" in error ? String(error.code) : "";
}
function copyName(name: string, label: string) {
  const suffix = " · " + label;
  let prefix = "";
  for (const character of name) {
    if (prefix.length + character.length + suffix.length > 120) break;
    prefix += character;
  }
  return prefix.trimEnd() + suffix;
}
function download(blob: Blob, name: string) {
  const link = document.createElement("a"),
    url = URL.createObjectURL(blob);
  link.href = url;
  link.download = (name.replace(/[<>:"/\\|?*]/gu, "-").slice(0, 100) || "ONYX") + ".ox";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
function discardRecovery(session: ProjectSession) {
  session.draftWork = session.draftWork
    .catch(() => {})
    .then(async () => {
      if (session.draftVersion !== null) {
        await db.removeDraft(session.draftId, session.draftVersion);
        session.draftVersion = null;
      }
    });
  return session.draftWork;
}
function queueDraft(
  session: ProjectSession,
  content: ProjectContent,
  name: string,
  replace?: DraftSummary,
) {
  session.draftWork = session.draftWork
    .catch(() => {})
    .then(async () => {
      const saved = await db.writeDraft({
        id: session.draftId,
        expectedVersion: session.draftVersion,
        name,
        content,
        projectId: session.saved?.id ?? null,
        projectVersion: session.saved?.version ?? null,
        replace,
      });
      session.draftVersion = saved.version;
    });
  return session.draftWork;
}
type Prompt = { key: number; question: ProjectQuestion; answer: (answer: ProjectAnswer) => void };

export function useProjectWorkspace(
  editor: ReturnType<typeof useEditor>,
  locale: LocalizedStudioProps["locale"],
  libraryOpen: boolean,
  onProjectOpened: () => void,
) {
  const copy = projectCopy[locale],
    controller = editor.controller;
  const library = useSyncExternalStore(
    controller.uploads.subscribe,
    controller.uploads.getSnapshot,
    controller.uploads.getSnapshot,
  );
  const signature = useMemo(
    () => editableSignature(editor.state.project, library),
    [editor.state.project, library],
  );
  const session = useMemo(() => sessionOf(controller), [controller]);
  useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot);
  const dirty = session.checkpoint !== signature;
  const savedVersion = session.saved?.version;
  const [items, setItems] = useState<ProjectSummary[]>([]);
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [listState, setListState] = useState<"loading" | "ready" | "error">("loading");
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState("");
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeIssue, setNoticeIssue] = useState("");
  const [draftIssue, setDraftIssue] = useState("");
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const pending = useRef<Prompt | null>(null);
  const sequence = useRef(0);
  const removal = useRef<Promise<void> | null>(null);
  const operation = useRef<AbortController | null>(null);
  const requestSave = useRef<() => void>(() => {});
  const flushOnLeave = useRef<() => void>(() => {});
  useEffect(() => {
    let mounted = true,
      generation = 0;
    async function refresh() {
      const n = ++generation;
      try {
        const [projects, recovery] = await Promise.all([
          libraryOpen ? db.list() : null,
          db.listDrafts(),
        ]);
        // The repository publishes synchronously when the transaction commits.
        // Let this tab paint the confirmed exit before removing its DOM node.
        if (removal.current) await removal.current;
        if (mounted && n === generation) {
          if (projects) {
            setItems((existing) => {
              const known = new Map(existing.map((item) => [item.id, item]));
              return projects.map((item) => {
                const current = known.get(item.id);
                return current?.version === item.version ? current : item;
              });
            });
            setListState("ready");
          }
          setDrafts(recovery);
        }
      } catch {
        if (mounted && n === generation) setListState("error");
      }
    }
    void refresh();
    const unsubscribe = db.subscribe(() => void refresh());
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [reload, libraryOpen]);
  useEffect(
    () => () => {
      operation.current?.abort();
      pending.current?.answer({ action: "cancel", name: "" });
      flushOnLeave.current();
    },
    [],
  );
  useEffect(() => {
    // Client-side navigation keeps this controller alive, including its unsaved originals.
    // The session owner releases the guard when it installs or disposes a controller.
    session.protectOnUnload(dirty);
  }, [session, dirty]);
  useEffect(() => {
    let current = true;
    let written = false;
    async function flush() {
      if (written) return;
      written = true;
      try {
        if (dirty) {
          await queueDraft(
            session,
            captureProject(controller, activeResources()),
            session.name || copy.untitled,
          );
        } else if (session.draftVersion !== null) await discardRecovery(session);
        if (current) setDraftIssue("");
      } catch (error) {
        if (current) setDraftIssue(issue(error) === "draft-limit" ? "full" : "failed");
      }
    }
    flushOnLeave.current = () => void flush();
    const timer = window.setTimeout(flushOnLeave.current, 1100);
    const backgrounded = () => {
      if (document.hidden) void flush();
    };
    document.addEventListener("visibilitychange", backgrounded);
    return () => {
      current = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", backgrounded);
    };
  }, [controller, session, savedVersion, dirty, signature, copy.untitled]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        e.key.toLowerCase() !== "s"
      )
        return;
      e.preventDefault();
      if (!e.isComposing && !document.querySelector("dialog:modal")) {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        requestSave.current();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  function ask(question: ProjectQuestion) {
    return new Promise<ProjectAnswer>((resolve) => {
      const prompt = {
        key: ++sequence.current,
        question,
        answer: (value: ProjectAnswer) => {
          pending.current = null;
          setPrompt(null);
          resolve(value);
        },
      };
      pending.current = prompt;
      setPrompt(prompt);
    });
  }
  function run(work: (signal: AbortSignal) => Promise<void>, saving = false) {
    if (operation.current) return;
    const job = new AbortController();
    operation.current = job;
    setNotice("");
    setNoticeIssue("");
    void work(job.signal)
      .catch((error) => {
        if (job.signal.aborted) return;
        if (saving) setFailed(true);
        const code = issue(error);
        setNoticeIssue(code || "failed");
        const messages: Record<string, string> = {
          quota: copy.quota,
          conflict: copy.conflict,
          missing: copy.missing,
          unavailable: copy.unavailable,
          unsupported: copy.version,
          version: copy.version,
          budget: copy.budget,
          corrupt: copy.corrupt,
          invalid: saving ? copy.nameInvalid : copy.corrupt,
        };
        setNotice(messages[code] ?? (saving ? copy.failed : copy.corrupt));
      })
      .finally(() => {
        if (operation.current === job) {
          operation.current = null;
          setBusy("");
        }
      });
  }
  function liveSignature() {
    return editableSignature(controller.getSnapshot().project, controller.uploads.getSnapshot());
  }
  async function save(
    signal: AbortSignal,
    fork = false,
    view: ViewMode = controller.getSnapshot().view,
  ) {
    const previous = fork ? null : session.saved;
    // Capture once, before a name prompt or asynchronous rendering. Only this
    // immutable revision may provide both the proof and the persisted bytes.
    setBusy(copy.saving);
    const snapshot = captureProject(controller, activeResources()),
      checkpoint = liveSignature();
    const id = fork ? projectId() : (previous?.id ?? snapshot.project.id);
    const createdAt = fork ? new Date().toISOString() : snapshot.project.createdAt;
    const updatedAt = new Date().toISOString();
    const content = { ...snapshot, project: { ...snapshot.project, id, createdAt, updatedAt } };
    // Already-stale saves can report the conflict before decoding either garment.
    // The write transaction still compares revisions after thumbnail generation.
    if (previous) await db.verifyRevision(id, previous.version);
    const { renderThumbnails } = await import("./project-render");
    const previews = await renderThumbnails(
      content,
      signal,
      checkpoint === session.checkpoint && previous?.previewRecipe === 2
        ? previous.previews
        : undefined,
    );
    signal.throwIfAborted();
    let name = previous?.name;
    if (!name) {
      setBusy("");
      const answer = await ask({
        title: fork ? copy.saveAs : copy.save,
        detail: fork ? copy.saveCopy : copy.saveFirst,
        confirm: copy.save,
        context: {
          name: session.name || copy.untitled,
          caption: session.saved ? copy.currentPreview : copy.newBadge,
          state: dirty ? copy.unsavedBadge : session.saved ? copy.savedBadge : undefined,
          previews,
          view,
        },
        storage: true,
        defaultName:
          fork && session.name ? copyName(session.name, copy.copy) : session.name || copy.untitled,
      });
      if (answer.action !== "confirm") return false;
      name = answer.name;
    }
    signal.throwIfAborted();
    setBusy(copy.saving);
    const record = await db.save({
      id,
      expectedVersion: previous?.version ?? null,
      name,
      content,
      previews,
    });
    session.bind(record, record.name, checkpoint);
    controller.setProjectIdentity(id, createdAt);
    setFailed(false);
    setNotice(copy.saved);
    if (checkpoint === liveSignature()) await discardRecovery(session).catch(() => {});
    if (!previous && navigator.storage?.persist) void navigator.storage.persist().catch(() => {});
    return true;
  }
  function saveAction(fork = false, view?: ViewMode) {
    run(async (signal) => {
      await save(signal, fork, view);
    }, true);
  }
  useEffect(() => {
    requestSave.current = () => saveAction();
  });

  async function allowReplace(signal: AbortSignal) {
    if (session.checkpoint === liveSignature()) return true;
    const a = await ask({
      title: copy.dirty,
      detail: copy.dirtyHint,
      confirm: copy.save,
      secondary: copy.discard,
      context: { name: session.name || copy.untitled, caption: copy.unsavedBadge },
    });
    if (a.action === "secondary") return true;
    if (a.action === "cancel") return false;
    return (await save(signal)) && session.checkpoint === liveSignature();
  }
  async function install(
    content: ProjectContent,
    name: string,
    signal: AbortSignal,
    saved: ProjectSummary | null = null,
    draft?: DraftSummary,
  ) {
    if (content.resources.size)
      await (await import("./project-resources")).validateEmbeddedResources(content, signal);
    const next = await prepareProject(content, editor.catalog, signal);
    let installed = false;
    try {
      if (!(await allowReplace(signal))) return false;
      signal.throwIfAborted();
      const target = sessionOf(next);
      target.bind(saved, name, !saved || draft ? "" : target.checkpoint);
      if (draft) target.useDraft(draft.id, draft.version);
      editor.install(next, content.resources);
      onProjectOpened();
      installed = true;
      if (session.draftId !== target.draftId) void discardRecovery(session).catch(() => {});
      setFailed(false);
      setDraftIssue("");
      return true;
    } finally {
      if (!installed) next.uploads.dispose();
    }
  }
  const open = (item: ProjectSummary) =>
    run(async (signal) => {
      setBusy(copy.opening);
      const stored = await db.load(item.id);
      if (await install(stored.content, stored.summary.name, signal, stored.summary))
        setNotice(copy.opened);
    });
  const recover = (item: DraftSummary) =>
    run(async (signal) => {
      setBusy(copy.opening);
      const stored = await db.loadDraft(item.id);
      const original = items.find(
        (i) => i.id === stored.summary.projectId && i.version === stored.summary.projectVersion,
      );
      const project = original
        ? stored.content.project
        : { ...stored.content.project, id: projectId() };
      if (
        await install(
          { ...stored.content, project },
          item.name,
          signal,
          original ?? null,
          stored.summary,
        )
      )
        setNotice(copy.recovered);
    });
  const fresh = () =>
    run(async (signal) => {
      const old = controller.getSnapshot().project;
      const project = createEditorProject(
        editor.catalog,
        old.garment.productId,
        old.garment.variantId,
        { id: projectId(), now: new Date().toISOString() },
      );
      if (!(await allowReplace(signal))) return;
      const next = await prepareProject(
        { project, originals: new Map(), resources: new Map() },
        editor.catalog,
        signal,
      );
      editor.install(next, new Map());
      onProjectOpened();
      void discardRecovery(session).catch(() => {});
      setFailed(false);
      setDraftIssue("");
    });
  const exportProject = (item?: ProjectSummary) =>
    run(async (signal) => {
      setBusy(copy.exporting);
      const stored = item ? await db.load(item.id) : null;
      const content = stored?.content ?? captureProject(controller, activeResources());
      const name = stored?.summary.name ?? (session.name || copy.untitled);
      const { exportOx } = await import("./project-archive");
      let completed = 0;
      const file = await exportOx(
        content,
        name,
        () => {
          setBusy(copy.exporting + " (" + (++completed).toLocaleString(locale) + ")");
        },
        signal,
      );
      signal.throwIfAborted();
      download(file, name);
      setNotice(copy.exported);
    });
  const importProject = (file: File) =>
    run(async (signal) => {
      setBusy(copy.importing);
      const { importOx } = await import("./project-archive");
      const { content, name } = await importOx(file, editor.catalog, signal);
      const now = new Date().toISOString();
      if (
        await install(
          {
            ...content,
            project: {
              ...content.project,
              id: projectId(),
              createdAt: now,
              updatedAt: now,
            },
          },
          name,
          signal,
        )
      )
        setNotice(copy.imported);
    });
  const manage = (
    item: ProjectSummary,
    kind: "rename" | "duplicate" | "remove",
    afterDelete?: () => Promise<void>,
  ) =>
    run(async () => {
      const a = await ask({
        title: copy[kind],
        detail:
          kind === "remove"
            ? copy.deleteDetail
            : kind === "duplicate"
              ? copy.saveCopy
              : copy.nameEdit,
        confirm: copy[kind],
        context: { name: item.name, caption: copy.lastPreview, previews: item.previews },
        destructive: kind === "remove",
        ...(kind !== "remove" && {
          defaultName: kind === "rename" ? item.name : copyName(item.name, copy.copy),
        }),
      });
      if (a.action !== "confirm") return;
      if (kind === "remove") {
        let release!: () => void;
        removal.current = new Promise<void>((resolve) => {
          release = resolve;
        });
        try {
          await db.remove(item.id, item.version);
          await afterDelete?.().catch(() => {});
        } finally {
          release();
          removal.current = null;
        }
        if (session.saved?.id === item.id) {
          session.bind(null, session.name, "");
          controller.setProjectIdentity(projectId(), new Date().toISOString());
        }
        setNotice(copy.deleted);
      } else if (kind === "duplicate") {
        await db.duplicate(item.id, item.version, a.name);
        setNotice(copy.duplicated);
      } else {
        const record = await db.rename(item.id, item.version, a.name);
        if (session.saved?.id === record.id && session.saved.version === item.version) {
          session.bind(record, record.name);
        }
        setNotice(copy.renamed);
      }
    });
  const manageDraft = (item: DraftSummary, replace: boolean) =>
    run(async () => {
      const a = await ask({
        title: replace ? copy.confirmReplace : copy.discardDraft,
        detail: item.name,
        confirm: replace ? copy.replace : copy.remove,
        destructive: true,
      });
      if (a.action !== "confirm") return;
      if (replace) {
        await queueDraft(
          session,
          captureProject(controller, activeResources()),
          session.name || copy.untitled,
          item,
        );
        setDraftIssue("");
      } else {
        await db.removeDraft(item.id, item.version);
        if (session.draftId === item.id) session.useDraft(item.id, null);
      }
    });
  const status: SaveState =
    busy === copy.saving
      ? "saving"
      : failed
        ? "failed"
        : dirty
          ? "unsaved"
          : session.saved
            ? "saved"
            : "notSaved";
  const dismiss = useCallback(() => setNotice(""), []);
  return {
    status,
    items,
    drafts,
    session,
    listState,
    dirty,
    busy,
    notice,
    noticeIssue,
    draftIssue,
    prompt,
    copy,
    save: saveAction,
    open,
    recover,
    fresh,
    exportProject,
    importProject,
    manage,
    manageDraft,
    retry: () => setReload((i) => i + 1),
    dismiss,
    cancel: () => operation.current?.abort(),
  };
}
export type ProjectWorkspace = ReturnType<typeof useProjectWorkspace>;
