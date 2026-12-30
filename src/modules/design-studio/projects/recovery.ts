import type { EditorController } from "../editor/controller";
import { projectId } from "../editor/document";
import type { StudioCatalog } from "../types";
import { activeResources } from "./active-resources";
import { captureTime, projectRepository as db, type DraftSummary } from "./project-repository";
import {
  editableSignature,
  prepareProject,
  sessionOf,
  type ProjectSession,
} from "./project-session";
import { captureProject, type ProjectContent, type ProjectSummary } from "./project-types";

export function signatureOf(controller: EditorController) {
  return editableSignature(controller.getSnapshot().project, controller.uploads.getSnapshot());
}

export async function prepareRecovery(
  content: ProjectContent,
  catalog: StudioCatalog,
  signal: AbortSignal,
) {
  if (content.resources.size)
    await (await import("./project-resources")).validateEmbeddedResources(content, signal);
  return prepareProject(content, catalog, signal);
}

export async function readRecovery(item: DraftSummary) {
  const { summary, content } = await db.loadDraft(item.id);
  if (summary.version !== item.version) throw new Error("Recovery changed");
  const original = await db.linkedProject(summary);
  // A stale association must never overwrite a newer manual save.
  if (!original && summary.projectId)
    return {
      summary,
      original,
      content: { ...content, project: { ...content.project, id: projectId() } },
    };
  return { summary, original, content };
}

export function bindRecovery(
  next: EditorController,
  summary: DraftSummary,
  original: ProjectSummary | null,
) {
  if (summary.view === "front" || summary.view === "back" || summary.view === "both")
    next.setView(summary.view);
  const session = sessionOf(next);
  session.startupComplete = true;
  session.bind(original, summary.name, summary.clean && original ? session.checkpoint : "");
  session.useDraft(summary.id, summary.version);
  session.storedSignature = signatureOf(next);
}

export async function latestRecovery(catalog: StudioCatalog, signal: AbortSignal) {
  const rows = await db.startupDrafts();
  if (rows === null) return { blank: true } as const;
  if (!rows.length) return;
  for (const [index, item] of rows.entries()) {
    signal.throwIfAborted();
    try {
      const { summary, original, content } = await readRecovery(item);
      const next = await prepareRecovery(content, catalog, signal);
      bindRecovery(next, summary, original);
      const session = sessionOf(next);
      session.recovered = index === 0 ? "latest" : "previous";
      session.restoreSignature = session.storedSignature!;
      return { next, resources: content.resources };
    } catch {
      // Read-only fallback. Leave damaged or incompatible data untouched.
      signal.throwIfAborted();
    }
  }
}

function meaningful(content: ProjectContent) {
  const { garment, sides } = content.project;
  return !!(
    sides.front.layerOrder.length ||
    sides.back.layerOrder.length ||
    content.originals.size ||
    garment.sizeId ||
    (garment.color && garment.color !== "black")
  );
}

// Capture committed model data synchronously, before the owning controller
// can be disposed. Serialize writes per design, coalescing redundant flushes.
export async function checkpointDraft(
  controller: EditorController,
  session: ProjectSession,
  untitled: string,
  afterSave = false,
  capturedAt = captureTime(),
) {
  const signature = signatureOf(controller);
  if (!afterSave && session.storedSignature === signature && !session.pendingWrites) return;
  const content = captureProject(controller, activeResources());
  if (!meaningful(content)) return;
  const { draftId, draftGeneration, saved, name, checkpoint } = session;
  const view = controller.getSnapshot().view;
  session.pendingWrites++;
  const work = session.draftWork
    .catch(() => {})
    .then(async () => {
      if (
        session.draftGeneration !== draftGeneration ||
        (!afterSave && session.storedSignature === signature)
      )
        return;
      const row = await db.writeDraft({
        id: draftId,
        expectedVersion: session.draftVersion,
        content,
        view,
        projectId: saved?.id ?? null,
        projectVersion: saved?.version ?? null,
        name: name || untitled,
        clean: !!saved && signature === checkpoint,
        capturedAt,
      });
      if (session.draftGeneration === draftGeneration) {
        session.draftVersion = row.version;
        session.storedSignature = signature;
      }
    });
  session.draftWork = work;
  try {
    await work;
  } finally {
    session.pendingWrites--;
  }
}
