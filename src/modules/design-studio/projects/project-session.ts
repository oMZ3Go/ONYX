import { isMaster } from "../pixels/png";
import type { StudioCatalog } from "../types";
import { EditorController } from "../editor/controller";
import { projectId, type EditorProject } from "../editor/document";
import { reviewQuantity } from "../review/sizes";
import type { UploadedAsset } from "../editor/upload-repository";
import { validateProjectContent, type ProjectContent, type ProjectSummary } from "./project-types";

export class ProjectSession {
  saved: ProjectSummary | null = null;
  name = "";
  draftId: string = projectId();
  draftVersion: number | null = null;
  draftWork: Promise<void> = Promise.resolve();
  storedSignature: string | null = null;
  startupComplete = false;
  skipWelcome = false;
  recovered?: "latest" | "previous";
  restoreSignature?: string;
  draftGeneration = 0;
  pendingWrites = 0;
  private listeners = new Set<() => void>();
  private changes = 0;
  private warnOnUnload = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = "";
  };
  constructor(public checkpoint: string) {}
  protectOnUnload(dirty: boolean) {
    if (dirty) window.addEventListener("beforeunload", this.warnOnUnload);
    else window.removeEventListener("beforeunload", this.warnOnUnload);
  }
  bind(saved: ProjectSummary | null, name: string, checkpoint = this.checkpoint) {
    this.saved = saved;
    this.name = name;
    this.checkpoint = checkpoint;
    this.changes++;
    this.listeners.forEach((listener) => listener());
  }
  useDraft(id: string, version: number | null) {
    this.draftGeneration++;
    this.draftId = id;
    this.draftVersion = version;
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  snapshot = () => this.changes;
}

const sessions = new WeakMap<EditorController, ProjectSession>();

/** Revisions also advance on undo. Compare edit contents only on committed changes. */
export function editableSignature(project: EditorProject, library: readonly UploadedAsset[]) {
  return JSON.stringify([
    project.garment,
    reviewQuantity(project),
    project.review?.otherSizes,
    project.sides,
    library.map((a) => a.record.id).sort(),
  ]);
}
export function sessionOf(controller: EditorController) {
  let session = sessions.get(controller);
  if (!session) {
    session = new ProjectSession(
      editableSignature(controller.getSnapshot().project, controller.uploads.getSnapshot()),
    );
    sessions.set(controller, session);
  }
  return session;
}

export async function prepareProject(
  content: ProjectContent,
  catalog: StudioCatalog,
  signal: AbortSignal,
) {
  await validateProjectContent(content, catalog);
  signal.throwIfAborted();
  const next = new EditorController(content.project, catalog);
  if (
    !content.project.sides.back.layerOrder.length &&
    content.project.sides.front.layerOrder.length
  )
    next.setView("front");
  try {
    for (const [id, file] of content.originals) {
      const asset = content.project.assets[id]!;
      const restored = isMaster(id)
        ? await next.uploads.stageMaster(file.blob, signal)
        : await next.uploads.importFile(
            new File([file.blob], file.name, { type: asset.mime }),
            signal,
          );
      if (
        restored.asset.record.id !== id ||
        restored.asset.record.pixels.width !== asset.pixels?.width ||
        restored.asset.record.pixels.height !== asset.pixels.height
      )
        throw new Error("Upload decode mismatch");
      if (file.listed === false) next.uploads.remove(id);
    }
    signal.throwIfAborted();
    return next;
  } catch (error) {
    next.uploads.dispose();
    throw error;
  }
}
