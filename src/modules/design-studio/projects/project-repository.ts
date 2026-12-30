import { isMaster, masterLimits } from "../pixels/png";
import { projectId, type EditorProject } from "../editor/document";
import { displayFileName, uploadPolicy } from "../editor/upload-policy";
import { parseEditorProject } from "../editor/validation";
import type { ViewMode } from "../types";
import type { ProjectContent, ProjectSummary } from "./project-types";

export type StorageIssue = "conflict" | "corrupt" | "unavailable" | "quota" | "missing" | "invalid";

export class ProjectStorageError extends Error {
  constructor(
    readonly code: StorageIssue,
    options?: ErrorOptions,
  ) {
    super(code, options);
    this.name = "ProjectStorageError";
  }
}

export function normalizeProjectName(value: string) {
  const name = value.trim();
  if (!name || name.length > 120 || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name)) {
    throw new ProjectStorageError("invalid");
  }
  return name;
}

type Metadata = Omit<ProjectSummary, "previews">;
export interface DraftSummary extends Metadata {
  view?: ViewMode;
  projectId: string | null;
  projectVersion: number | null;
  clean?: boolean;
  capturedAt?: number;
}
type Previews = ProjectSummary["previews"];
interface SaveRequest {
  id: string;
  expectedVersion: number | null;
  name: string;
  content: ProjectContent;
  previews: Previews;
}
interface DraftRequest extends Omit<SaveRequest, "previews"> {
  view?: ViewMode;
  projectId: string | null;
  projectVersion: number | null;
  clean?: boolean;
  capturedAt?: number;
}

interface BinaryRef {
  digest: string;
  size: number;
  type: string;
}
interface StoredContent {
  project: EditorProject;
  originals: [id: string, name: string, ref: BinaryRef, listed?: boolean][];
  resources: [url: string, ref: BinaryRef][];
  digests: string[];
}
// Reserved key, outside the project ID namespace. No schema upgrade or
// destructive migration of legacy draft records is necessary.
const blankIntent = "recovery/blank";
// Never discard a healthy older design in favour of a known corrupt revision.
// The observation lives only in this tab and is checked again under the write lock.
const unreadable = new Map<string, number>();
export const captureTime = () => performance.timeOrigin + performance.now();

const stores = ["projects", "drafts", "documents", "blobs", "previews"];
const databaseName = "onyx-designs";
const digestCache = new WeakMap<Blob, Promise<string>>();
let connection: Promise<IDBDatabase> | undefined;

function digestOf(blob: Blob) {
  let digest = digestCache.get(blob);
  if (!digest) {
    digest = blob.arrayBuffer().then(async (buffer) => {
      const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", buffer));
      return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    });
    digestCache.set(blob, digest);
    void digest.catch(() => digestCache.delete(blob));
  }
  return digest;
}

function database() {
  if (!connection) {
    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      let blocked = false;
      request.onblocked = () => {
        blocked = true;
        reject(new ProjectStorageError("unavailable"));
      };
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore("projects", { keyPath: "id" });
        db.createObjectStore("drafts", { keyPath: "id" });
        db.createObjectStore("documents").createIndex("byDigest", "digests", { multiEntry: true });
        db.createObjectStore("blobs");
        db.createObjectStore("previews");
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) {
          db.close();
          return;
        }
        const close = () => {
          if (connection === opening) connection = undefined;
          db.close();
        };
        db.onversionchange = close;
        db.onclose = close;
        resolve(db);
      };
    });
    connection = opening;
    void opening.catch(() => {
      if (connection === opening) connection = undefined;
    });
  }
  return connection;
}

function result<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction<T>(
  tables: string[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => Promise<T>,
) {
  try {
    const db = await database();
    const tx = db.transaction(
      tables,
      mode,
      mode === "readwrite" && tables.includes("drafts") ? { durability: "strict" } : undefined,
    );
    const complete = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new ProjectStorageError("unavailable"));
    });
    const value = work(tx).catch((error: unknown) => {
      try {
        tx.abort();
      } catch {
        // The browser may already have aborted a failed request.
      }
      throw error;
    });
    const [output] = await Promise.all([value, complete]);
    return output;
  } catch (error) {
    if (error instanceof ProjectStorageError) throw error;
    const code =
      error instanceof DOMException && error.name === "QuotaExceededError"
        ? "quota"
        : "unavailable";
    throw new ProjectStorageError(code, { cause: error });
  }
}

function canonical(input: unknown, issue: "invalid" | "corrupt") {
  try {
    return parseEditorProject(input);
  } catch (cause) {
    throw new ProjectStorageError(issue, { cause });
  }
}

function checkUploadRefs(
  project: EditorProject,
  originals: StoredContent["originals"],
  issue: StorageIssue,
) {
  const expected = Object.values(project.assets).filter((asset) => asset.source.kind === "local");
  const refs = new Map(originals.map(([id, name, ref, listed]) => [id, { name, ref, listed }]));
  if (
    expected.length !== originals.length ||
    expected.filter((a) => !isMaster(a.id)).length > uploadPolicy.assets
  )
    throw new ProjectStorageError(issue);
  for (const asset of expected) {
    const original = refs.get(asset.id);
    if (
      !original ||
      typeof original.name !== "string" ||
      (original.listed !== undefined && typeof original.listed !== "boolean") ||
      displayFileName(original.name) !== original.name ||
      original.ref.size !== asset.byteLength ||
      original.ref.digest !== asset.sha256 ||
      (isMaster(asset.id)
        ? original.listed !== false || asset.byteLength > masterLimits.fileBytes
        : asset.byteLength > uploadPolicy.fileBytes)
    )
      throw new ProjectStorageError(issue);
  }
}

async function prepare(content: ProjectContent, id = content.project.id) {
  const project = canonical({ ...content.project, id }, "invalid");
  const blobs = new Map<string, Blob>();
  const stored: StoredContent = { project, originals: [], resources: [], digests: [] };
  async function reference(blob: Blob): Promise<BinaryRef> {
    if (!(blob instanceof Blob) || !blob.size) throw new ProjectStorageError("invalid");
    const digest = await digestOf(blob);
    blobs.set(digest, blob);
    return { digest, size: blob.size, type: blob.type };
  }
  // Sequential hashing bounds temporary memory to one original. Immutable
  // Blobs retain their digests across saves and recovery checkpoints.
  if (content.originals.size > uploadPolicy.assets + masterLimits.count)
    throw new ProjectStorageError("invalid");
  for (const [key, original] of content.originals) {
    const asset = project.assets[key];
    if (
      asset?.source.kind !== "local" ||
      asset.byteLength !== original.blob.size ||
      original.blob.size > (isMaster(key) ? masterLimits.fileBytes : uploadPolicy.fileBytes)
    )
      throw new ProjectStorageError("invalid");
    stored.originals.push([key, original.name, await reference(original.blob), original.listed]);
  }
  checkUploadRefs(project, stored.originals, "invalid");
  for (const [url, blob] of content.resources) stored.resources.push([url, await reference(blob)]);
  stored.digests = [...blobs.keys()];
  return { stored, blobs };
}

type Prepared = Awaited<ReturnType<typeof prepare>>;
type Table = "projects" | "drafts";
const documentKey = (table: Table, id: string) => table + "/" + id;

class CollectedDuringSave extends ProjectStorageError {
  constructor() {
    super("conflict");
  }
}

async function writeContent<T>(
  data: Prepared,
  work: (tx: IDBTransaction, bytes: Map<string, ArrayBuffer>) => Promise<T>,
) {
  // Catalog-only edits can enter the write transaction immediately on pagehide.
  if (!data.blobs.size) return update((tx) => work(tx, new Map()));
  // WebKit's private stores can reject Blob/File with UnknownError. Native
  // binary ArrayBuffers work there. Only materialize bytes missing from IDB.
  const missing = await transaction(["blobs"], "readonly", async (tx) => {
    const store = tx.objectStore("blobs");
    const keys = await Promise.all(data.stored.digests.map((id) => result(store.getKey(id))));
    return data.stored.digests.filter((_, index) => keys[index] === undefined);
  });
  const bytes = new Map<string, ArrayBuffer>();
  for (const digest of missing) bytes.set(digest, await data.blobs.get(digest)!.arrayBuffer());
  try {
    return await update((tx) => work(tx, bytes));
  } catch (error) {
    if (!(error instanceof CollectedDuringSave)) throw error;
    // Another tab removed the last owner between the preflight and write.
    // Retain that version check and retry once with every source available.
    for (const [id, blob] of data.blobs)
      if (!bytes.has(id)) bytes.set(id, await blob.arrayBuffer());
    return update((tx) => work(tx, bytes));
  }
}

async function putContent(
  tx: IDBTransaction,
  key: string,
  data: Prepared,
  bytes: Map<string, ArrayBuffer>,
) {
  const documents = tx.objectStore("documents");
  const previous: StoredContent | undefined = await result(documents.get(key));
  const blobs = tx.objectStore("blobs");
  for (const digest of data.stored.digests) {
    if ((await result(blobs.getKey(digest))) !== undefined) continue;
    const original = bytes.get(digest);
    if (!original) throw new CollectedDuringSave();
    await result(blobs.add(original, digest));
  }
  await result(documents.put(data.stored, key));
  await collect(
    tx,
    (previous?.digests ?? []).filter((digest) => !data.blobs.has(digest)),
  );
}

async function collect(tx: IDBTransaction, digests: string[]) {
  const owners = tx.objectStore("documents").index("byDigest");
  for (const digest of digests) {
    if (!(await result(owners.count(digest)))) await result(tx.objectStore("blobs").delete(digest));
  }
}

async function readContent(tx: IDBTransaction, key: string) {
  const stored: StoredContent | undefined = await result(tx.objectStore("documents").get(key));
  if (!stored || !Array.isArray(stored.digests)) throw new ProjectStorageError("corrupt");
  const blobs = new Map<string, Blob>();
  for (const digest of stored.digests) {
    const value: unknown = await result(tx.objectStore("blobs").get(digest));
    const blob = value instanceof ArrayBuffer ? new Blob([value]) : value;
    if (!(blob instanceof Blob)) throw new ProjectStorageError("corrupt");
    blobs.set(digest, blob);
  }
  return { stored, blobs };
}

async function restore({ stored, blobs }: Prepared): Promise<ProjectContent> {
  try {
    const project = canonical(stored.project, "corrupt");
    checkUploadRefs(project, stored.originals, "corrupt");
    for (const [digest, blob] of blobs) {
      if ((await digestOf(blob)) !== digest) throw new ProjectStorageError("corrupt");
    }
    function resolve(ref: BinaryRef) {
      const blob = blobs.get(ref.digest);
      if (!blob || blob.size !== ref.size) throw new ProjectStorageError("corrupt");
      return blob.type === ref.type ? blob : blob.slice(0, blob.size, ref.type);
    }
    return {
      project,
      originals: new Map(
        stored.originals.map(([id, name, ref, listed]) => [
          id,
          { name, blob: resolve(ref), listed },
        ]),
      ),
      resources: new Map(stored.resources.map(([url, ref]) => [url, resolve(ref)])),
    };
  } catch (cause) {
    throw new ProjectStorageError("corrupt", { cause });
  }
}

function checkVersion(value: Metadata | undefined, expected: number | null) {
  if ((value?.version ?? null) !== expected) throw new ProjectStorageError("conflict");
}
function metadata(id: string, name: string, previous?: Metadata): Metadata {
  return {
    id,
    name: normalizeProjectName(name),
    version: (previous?.version ?? 0) + 1,
    modified: new Date().toISOString(),
  };
}
async function required<T>(
  tx: IDBTransaction,
  table: string,
  key: string,
  missing: StorageIssue = "missing",
): Promise<T> {
  const item = await result(tx.objectStore(table).get(key));
  if (item === undefined) throw new ProjectStorageError(missing);
  return item as T;
}
async function packPreview(blob: Blob) {
  return { bytes: await blob.arrayBuffer(), type: blob.type };
}
type StoredPreviews = Partial<
  Record<keyof Previews, Awaited<ReturnType<typeof packPreview>> | Blob>
>;
function previewBlobs(stored?: StoredPreviews): Previews {
  function unpack(value: StoredPreviews["front"]) {
    if (value instanceof Blob) return value;
    if (!(value?.bytes instanceof ArrayBuffer) || typeof value.type !== "string") return new Blob();
    return new Blob([value.bytes], { type: value.type });
  }
  return { front: unpack(stored?.front), back: unpack(stored?.back) };
}
async function previewsOf(tx: IDBTransaction, id: string) {
  return previewBlobs(await result(tx.objectStore("previews").get(id)));
}
async function erase(tx: IDBTransaction, table: Table, id: string, version: number) {
  checkVersion(await required<Metadata>(tx, table, id), version);
  const docs = tx.objectStore("documents");
  const key = documentKey(table, id);
  const old: StoredContent | undefined = await result(docs.get(key));
  await result(docs.delete(key));
  await result(tx.objectStore(table).delete(id));
  if (table === "projects") await result(tx.objectStore("previews").delete(id));
  await collect(tx, old?.digests ?? []);
}

const events = new EventTarget();
let channel: BroadcastChannel | undefined;
function notifications() {
  if (channel || typeof BroadcastChannel === "undefined") return channel;
  try {
    channel = new BroadcastChannel(databaseName);
    channel.onmessage = () => events.dispatchEvent(new Event("change"));
  } catch {
    // Privacy settings can disable cross-tab messages independently of storage.
  }
  return channel;
}
function subscribe(callback: () => void) {
  notifications();
  events.addEventListener("change", callback);
  return () => events.removeEventListener("change", callback);
}
async function update<T>(work: (tx: IDBTransaction) => Promise<T>) {
  const value = await transaction(stores, "readwrite", work);
  events.dispatchEvent(new Event("change"));
  try {
    notifications()?.postMessage("change");
  } catch {
    // Notification failure cannot roll back the already committed transaction.
  }
  return value;
}
function newest<T extends Metadata>(values: T[]) {
  return values.sort(
    (a, b) => String(b.modified).localeCompare(String(a.modified)) || a.id.localeCompare(b.id),
  );
}

async function load(id: string) {
  const { summary, data } = await transaction(stores, "readonly", async (tx) => ({
    summary: {
      ...(await required<Metadata>(tx, "projects", id)),
      previews: await previewsOf(tx, id),
    },
    data: await readContent(tx, documentKey("projects", id)),
  }));
  const content = await restore(data);
  if (content.project.id !== id) throw new ProjectStorageError("corrupt");
  return { summary, content };
}

/** Exercise a real binary write in the same store as save and recovery.
 * Temporary keys are removed in the same transaction, including on abort. */
export async function checkMasterStorage(content: ProjectContent, signal: AbortSignal) {
  const prepared = await prepare(content);
  const storage = await navigator.storage?.estimate?.();
  let needed = 0;
  const missing = await transaction(["blobs"], "readonly", async (tx) => {
    const ids: string[] = [];
    for (const [id, blob] of prepared.blobs)
      if ((await result(tx.objectStore("blobs").getKey(id))) === undefined) {
        needed += blob.size;
        ids.push(id);
      }
    return ids;
  });
  signal.throwIfAborted();
  if (storage?.quota !== undefined && storage.quota - (storage.usage ?? 0) < needed + 1024 ** 2)
    throw new ProjectStorageError("quota");
  for (const id of missing) {
    const bytes = await prepared.blobs.get(id)!.arrayBuffer();
    signal.throwIfAborted();
    await transaction(["blobs"], "readwrite", async (tx) => {
      const key = "staging/" + projectId(),
        store = tx.objectStore("blobs");
      await result(store.add(bytes, key));
      await result(store.delete(key));
    });
  }
}
export const projectRepository = {
  subscribe,
  load,
  async verifyRevision(id: string, expected: number) {
    await transaction(["projects"], "readonly", async (tx) => {
      const current: Metadata | undefined = await result(tx.objectStore("projects").get(id));
      checkVersion(current, expected);
    });
  },
  async list(): Promise<ProjectSummary[]> {
    return transaction(["projects", "previews"], "readonly", async (tx) => {
      const all: Metadata[] = await result(tx.objectStore("projects").getAll());
      return Promise.all(
        newest(all).map(async (row) => ({ ...row, previews: await previewsOf(tx, row.id) })),
      );
    });
  },
  async linkedProject(draft: DraftSummary): Promise<ProjectSummary | null> {
    if (!draft.projectId) return null;
    const id = draft.projectId;
    return transaction(["projects", "previews"], "readonly", async (tx) => {
      const row: Metadata | undefined = await result(tx.objectStore("projects").get(id));
      if (!row || row.version !== draft.projectVersion) return null;
      return { ...row, previews: await previewsOf(tx, id) };
    });
  },
  async save({
    id,
    expectedVersion,
    name,
    content,
    previews,
  }: SaveRequest): Promise<ProjectSummary> {
    if (!(previews.front instanceof Blob) || !(previews.back instanceof Blob))
      throw new ProjectStorageError("invalid");
    const data = await prepare(content, id);
    const encoded = {
      front: await packPreview(previews.front),
      back: await packPreview(previews.back),
    };
    return writeContent(data, async (tx, bytes) => {
      const projects = tx.objectStore("projects");
      const previous: Metadata | undefined = await result(projects.get(id));
      checkVersion(previous, expectedVersion);
      const row = { ...metadata(id, name, previous), previewRecipe: 2 };
      await putContent(tx, documentKey("projects", id), data, bytes);
      await result(projects.put(row));
      await result(tx.objectStore("previews").put(encoded, id));
      return { ...row, previews };
    });
  },
  async rename(id: string, version: number, name: string) {
    return update(async (tx) => {
      const original = await required<Metadata>(tx, "projects", id);
      checkVersion(original, version);
      const row = { ...metadata(id, name, original), previewRecipe: original.previewRecipe };
      await result(tx.objectStore("projects").put(row));
      const drafts = tx.objectStore("drafts");
      const entries: DraftSummary[] = await result(drafts.getAll());
      for (const draft of entries) {
        if (draft.projectId === id && draft.projectVersion === version)
          await result(drafts.put({ ...draft, name: row.name, projectVersion: row.version }));
      }
      return { ...row, previews: await previewsOf(tx, id) };
    });
  },
  async duplicate(id: string, version: number, name: string) {
    // Validate the source before creating another owner of its original bytes.
    // Recheck its version under the write lock after asynchronous verification.
    checkVersion((await load(id)).summary, version);
    return update(async (tx) => {
      const original = await required<Metadata>(tx, "projects", id);
      checkVersion(original, version);
      const fork = { ...metadata(projectId(), name), previewRecipe: original.previewRecipe };
      const data = await required<StoredContent>(
        tx,
        "documents",
        documentKey("projects", id),
        "corrupt",
      );
      const encoded: StoredPreviews = (await result(tx.objectStore("previews").get(id))) ?? {};
      const project = canonical(
        { ...data.project, id: fork.id, createdAt: fork.modified, updatedAt: fork.modified },
        "corrupt",
      );
      await result(
        tx.objectStore("documents").add({ ...data, project }, documentKey("projects", fork.id)),
      );
      await result(tx.objectStore("projects").add(fork));
      await result(tx.objectStore("previews").add(encoded, fork.id));
      return { ...fork, previews: previewBlobs(encoded) };
    });
  },
  remove: (id: string, version: number) => update((tx) => erase(tx, "projects", id, version)),
  async startupDrafts(): Promise<DraftSummary[] | null> {
    return transaction(["drafts", "previews"], "readonly", async (tx) => {
      if (await result(tx.objectStore("previews").get(blankIntent))) return null;
      return newest(await result(tx.objectStore("drafts").getAll()));
    });
  },
  async chooseBlank(blank: boolean, at = captureTime()) {
    return transaction(["drafts", "previews"], "readwrite", async (tx) => {
      const store = tx.objectStore("previews");
      const intent = await result(store.get(blankIntent));
      if (!blank && !intent) return;
      const records: DraftSummary[] = await result(tx.objectStore("drafts").getAll());
      if (records.some((row) => (row.capturedAt ?? 0) > at) || intent > at)
        throw new ProjectStorageError("conflict");
      if (blank) await result(store.put(at, blankIntent));
      else await result(store.delete(blankIntent));
    });
  },
  async listDrafts(): Promise<DraftSummary[]> {
    return transaction(["drafts"], "readonly", async (tx) =>
      newest(await result(tx.objectStore("drafts").getAll())),
    );
  },
  async loadDraft(id: string) {
    let version: number | undefined;
    try {
      const { summary, data } = await transaction(stores, "readonly", async (tx) => {
        const summary = await required<DraftSummary>(tx, "drafts", id);
        version = summary.version;
        return { summary, data: await readContent(tx, documentKey("drafts", id)) };
      });
      const content = await restore(data);
      unreadable.delete(id);
      return { summary, content };
    } catch (error) {
      if (version !== undefined && error instanceof ProjectStorageError && error.code === "corrupt")
        unreadable.set(id, version);
      throw error;
    }
  },
  async writeDraft({
    id,
    expectedVersion,
    projectId,
    projectVersion,
    view,
    name,
    content,
    clean = false,
    capturedAt = captureTime(),
  }: DraftRequest) {
    const data = await prepare(content, projectId ?? content.project.id);
    return writeContent(data, async (tx, bytes) => {
      const drafts = tx.objectStore("drafts");
      const previous: DraftSummary | undefined = await result(drafts.get(id));
      checkVersion(previous, expectedVersion);
      const rows: DraftSummary[] = newest(await result(drafts.getAll()));
      const choices = tx.objectStore("previews");
      // Compare under the same lock as the write, after asynchronous hashing.
      // A late capture cannot evict a newer design or undo a blank choice.
      if (
        (await result(choices.get(blankIntent))) > capturedAt ||
        rows.some(
          (row) =>
            (row.capturedAt ?? 0) > capturedAt ||
            (projectId && row.projectId === projectId && row.id !== id && !previous),
        )
      )
        throw new ProjectStorageError("conflict");
      const row: DraftSummary = {
        ...metadata(id, name, previous),
        projectId,
        projectVersion,
        view,
        clean,
        capturedAt,
      };
      const last = Date.parse(rows[0]?.modified ?? "");
      if (last >= Date.parse(row.modified)) row.modified = new Date(last + 1).toISOString();
      await putContent(tx, documentKey("drafts", id), data, bytes);
      await result(drafts.put(row));
      // Retire only after the new owner and all binary dependencies are present.
      // Any abort rolls the entire rotation back, including reference collection.
      if (!previous && rows.length >= 2) {
        const oldest =
          rows.find((item) => unreadable.get(item.id) === item.version) ?? rows[rows.length - 1]!;
        await erase(tx, "drafts", oldest.id, oldest.version);
      }
      await result(choices.delete(blankIntent));
      return row;
    });
  },
  removeDraft: (id: string, version: number) => update((tx) => erase(tx, "drafts", id, version)),
};
