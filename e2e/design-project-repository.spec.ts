import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test, expect, type Page } from "./browser-test";
import { fixtureStudioCatalog as catalog } from "../src/modules/design-studio/catalog/fixtures";
import { createProject } from "../src/modules/design-studio/state";
import { migrateProject } from "../src/modules/design-studio/editor/migration";
import type { ProjectContent } from "../src/modules/design-studio/projects/project-types";
import type { projectRepository } from "../src/modules/design-studio/projects/project-repository";

const prefix = "/__storage_fixture__/";
const source = resolve("src/modules/design-studio");
const compiled = new Map<string, string>();
const project = migrateProject(
  createProject(catalog.revision, "onyx-hoodie", "hoodie-black"),
  catalog,
  {
    now: "2026-12-01T12:00:00.000Z",
    id: "document",
  },
);

declare global {
  interface Window {
    storageTest: {
      repo: typeof projectRepository;
      content: ProjectContent;
      previews: Record<"front" | "back", Blob>;
    };
  }
}

test.beforeEach(async ({ context }) => {
  // Serve isolated test modules through Playwright; exercise the browser's
  // native transactions without a test-only endpoint in the production app.
  await context.route("**" + prefix + "**", async (route) => {
    const key = new URL(route.request().url()).pathname.slice(prefix.length);
    if (key === "index") {
      await route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>Storage test</title>",
      });
      return;
    }
    if (key !== "pixels/png" && !/^(?:editor|projects)\/[\w-]+(?:\.json)?$/.test(key))
      throw new Error("Unexpected test module " + key);
    let body = compiled.get(key);
    if (!body) {
      const json = key.endsWith(".json");
      const input = await readFile(resolve(source, key + (json ? "" : ".ts")), "utf8");
      if (json) {
        body = "export default " + input;
      } else {
        const { default: ts } = await import("typescript");
        body = ts.transpileModule(input, {
          compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
        }).outputText;
      }
      compiled.set(key, body);
    }
    await route.fulfill({ contentType: "application/javascript", body });
  });
});

async function start(page: Page) {
  await page.goto(prefix + "index");
  await page.evaluate(
    async ({ url, project }) => {
      const { projectRepository: repo } = await import(url);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 2;
      const image = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!)));
      const bytes = new Uint8Array(
        await crypto.subtle.digest("SHA-256", await image.arrayBuffer()),
      );
      const digest = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
      const id = "local-" + digest;
      window.storageTest = {
        repo,
        content: {
          project: {
            ...project,
            assets: {
              [id]: {
                id,
                sha256: digest,
                source: { kind: "local" },
                mime: "image/png",
                pixels: { width: 2, height: 2 },
                byteLength: image.size,
              },
            },
          },
          originals: new Map([[id, { name: "شفاف.png", blob: image, listed: false }]]),
          resources: new Map(),
        },
        previews: { front: image, back: image },
      };
    },
    { url: prefix + "projects/project-repository", project },
  );
}

test("two tabs race on one revision and only the committed design notifies the other tab", async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await Promise.all([start(page), start(other)]);
  await page.evaluate(async () => {
    const { repo, content, previews } = window.storageTest;
    await repo.save({
      id: "shared",
      expectedVersion: null,
      name: "Arabic عربي",
      content,
      previews,
    });
    repo.subscribe(() => (document.body.dataset.notice = "true"));
  });
  await other.evaluate(() =>
    window.storageTest.repo.subscribe(() => (document.body.dataset.notice = "true")),
  );
  const attempts = await Promise.all(
    [page, other].map((p, i) =>
      p.evaluate(async (i) => {
        try {
          return (await window.storageTest.repo.rename("shared", 1, "revision " + i)).version;
        } catch (error) {
          return (error as { code: string }).code;
        }
      }, i),
    ),
  );
  expect(attempts).toEqual(expect.arrayContaining([2, "conflict"]));
  for (const tab of [page, other])
    await expect(tab.locator("body")).toHaveAttribute("data-notice", "true");
  await other.reload();
  await start(other);
  expect(
    await other.evaluate(async () => {
      const { content, summary } = await window.storageTest.repo.load("shared");
      return [
        content.project.id,
        summary.version,
        [...content.originals.values()][0]!.name,
        [...content.originals.values()][0]!.listed,
        content.originals.size,
      ];
    }),
  ).toEqual(["shared", 2, "شفاف.png", false, 1]);
});

test("shared originals survive forks and explicit draft replacement, then are collected with their final owner", async ({
  page,
}) => {
  await start(page);
  const observations = await page.evaluate(async () => {
    const { repo, content, previews } = window.storageTest;
    const save = { content, previews, expectedVersion: null, name: "Original", id: "named" };
    const named = await repo.save(save);
    const fork = await repo.duplicate(named.id, 1, "نسخة");
    const draft = {
      content,
      name: "Draft",
      expectedVersion: null,
      projectId: named.id,
      projectVersion: 1,
    };
    await repo.writeDraft({ ...draft, id: "a" });
    await repo.writeDraft({ ...draft, id: "b" });
    const denied = await repo.writeDraft({ ...draft, id: "c" }).catch((e) => e.code);
    const stale = await repo
      .writeDraft({ ...draft, id: "c", replace: { id: "a", version: 2 } })
      .catch((e) => e.code);
    const put = IDBObjectStore.prototype.put;
    let interrupted;
    try {
      IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore["put"]>) {
        if (this.name === "drafts") throw new DOMException("Test interruption", "AbortError");
        return put.apply(this, args);
      };
      interrupted = await repo
        .writeDraft({ ...draft, id: "c", replace: { id: "a", version: 1 } })
        .catch((e) => e.code);
    } finally {
      IDBObjectStore.prototype.put = put;
    }
    const before = (await repo.listDrafts()).map((d) => d.id).sort();
    await repo.writeDraft({ ...draft, id: "c", replace: { id: "a", version: 1 } });
    await repo.remove(named.id, 1);
    const stored = await repo.load(fork.id);
    await repo.remove(fork.id, 1);
    await repo.removeDraft("b", 1);
    const recovered = await repo.loadDraft("c");
    function countBlobs() {
      return new Promise<number>((resolve, reject) => {
        const open = indexedDB.open("onyx-designs");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const count = db.transaction("blobs").objectStore("blobs").count();
          count.onsuccess = () => {
            resolve(count.result);
            db.close();
          };
          count.onerror = () => reject(count.error);
        };
      });
    }
    const onlyDraft = await countBlobs();
    await repo.removeDraft("c", 1);
    return {
      denied,
      stale,
      interrupted,
      before,
      independent: stored.content.project.id === fork.id,
      named: (await repo.list()).length,
      recovered: recovered.content.originals.size,
      onlyDraft,
      remaining: await countBlobs(),
    };
  });
  expect(observations).toEqual({
    denied: "draft-limit",
    stale: "conflict",
    interrupted: "unavailable",
    before: ["a", "b"],
    independent: true,
    named: 0,
    recovered: 1,
    onlyDraft: 1,
    remaining: 0,
  });
});

test("a newer database or denied storage produces a recoverable error without resetting saved content", async ({
  page,
}) => {
  await start(page);
  const results = await page.evaluate(async () => {
    const { repo, content, previews } = window.storageTest;
    const open = IDBFactory.prototype.open;
    let denied;
    try {
      IDBFactory.prototype.open = function () {
        throw new DOMException("Private mode", "SecurityError");
      };
      denied = await repo.list().catch((e) => e.code);
    } finally {
      IDBFactory.prototype.open = open;
    }
    const Channel = window.BroadcastChannel;
    let notifications = 0;
    let savedVersion;
    try {
      window.BroadcastChannel = class extends Channel {
        constructor(name: string) {
          super(name);
          this.close();
          throw new DOMException("Notifications disabled", "SecurityError");
        }
      };
      repo.subscribe(() => notifications++);
      savedVersion = (
        await repo.save({ id: "known", expectedVersion: null, name: "First", content, previews })
      ).version;
    } finally {
      window.BroadcastChannel = Channel;
    }
    const send = Channel.prototype.postMessage;
    try {
      Channel.prototype.postMessage = () => {
        throw new DOMException("Send disabled", "SecurityError");
      };
      await repo.rename("known", savedVersion, "Known");
    } finally {
      Channel.prototype.postMessage = send;
    }
    const upgraded = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("onyx-designs", 2);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      const unavailable = await repo.list().catch((e) => e.code);
      const preserved = await new Promise<string>((resolve, reject) => {
        const read = upgraded.transaction("projects").objectStore("projects").get("known");
        read.onsuccess = () => resolve(read.result.name);
        read.onerror = () => reject(read.error);
      });
      return { denied, unavailable, preserved, notifications };
    } finally {
      upgraded.close();
    }
  });
  expect(results).toEqual({
    denied: "unavailable",
    unavailable: "unavailable",
    preserved: "Known",
    notifications: 2,
  });
});

test("a late quota failure rolls back the document, metadata and new binary, and damaged bytes fail restoration", async ({
  page,
}) => {
  await start(page);
  const results = await page.evaluate(async () => {
    const { repo, content, previews } = window.storageTest;
    const save = { id: "saved", content, previews, name: "First", expectedVersion: null };
    await repo.save(save);
    const originalPut = IDBObjectStore.prototype.put;
    let failure;
    try {
      IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore["put"]>) {
        if (this.name === "previews") throw new DOMException("Test quota", "QuotaExceededError");
        return originalPut.apply(this, args);
      };
      const resources = new Map([["/test/resource", new Blob(["additional bytes"])]]);
      failure = await repo
        .save({ ...save, expectedVersion: 1, name: "Second", content: { ...content, resources } })
        .catch((e) => e.code);
    } finally {
      IDBObjectStore.prototype.put = originalPut;
    }
    const original = await repo.load("saved");
    const count = await new Promise<number>((resolve, reject) => {
      const open = indexedDB.open("onyx-designs");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result,
          tx = db.transaction(["blobs", "previews"], "readwrite"),
          blobs = tx.objectStore("blobs");
        const count = blobs.count();
        const original = Object.values(content.project.assets)[0]!;
        // Preserve the length so a size-only validation cannot catch the corruption.
        blobs.put(new ArrayBuffer(original.byteLength), original.sha256);
        tx.objectStore("previews").delete("saved");
        tx.oncomplete = () => {
          resolve(count.result);
          db.close();
        };
        tx.onabort = () => reject(tx.error);
      };
    });
    const corrupt = await repo.load("saved").catch((e) => e.code);
    const [card] = await repo.list();
    return {
      failure,
      name: original.summary.name,
      version: original.summary.version,
      resources: original.content.resources.size,
      count,
      corrupt,
      gallery: [card?.id, card?.previews.front.size, card?.previews.back.size],
    };
  });
  expect(results).toEqual({
    failure: "quota",
    name: "First",
    version: 1,
    resources: 0,
    count: 1,
    corrupt: "corrupt",
    gallery: ["saved", 0, 0],
  });
});

test("repeated save and reopen retain a large original without duplicating its binary", async ({
  page,
}, testInfo) => {
  await start(page);
  const measurements = await page.evaluate(async () => {
    const { repo, content, previews } = window.storageTest;
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 1400;
    const ctx = canvas.getContext("2d")!;
    const pixels = ctx.createImageData(canvas.width, canvas.height);
    let random = 3491;
    for (let i = 0; i < pixels.data.length; i += 4) {
      random = (Math.imul(1664525, random) + 1013904223) >>> 0;
      pixels.data[i] = random >>> 24;
      pixels.data[i + 1] = (random >>> 16) & 255;
      pixels.data[i + 2] = (random >>> 8) & 255;
      pixels.data[i + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
    const image = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!)));
    const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", await image.arrayBuffer()));
    const digest = Array.from(bytes, (v) => v.toString(16).padStart(2, "0")).join("");
    const id = "local-" + digest;
    const project = {
      ...content.project,
      assets: {
        [id]: {
          ...Object.values(content.project.assets)[0]!,
          id,
          sha256: digest,
          byteLength: image.size,
          pixels: { width: canvas.width, height: canvas.height },
        },
      },
    };
    const large = {
      ...content,
      project,
      originals: new Map([[id, { name: "noise.png", blob: image }]]),
    };
    const saves = [],
      opens = [],
      originals = [];
    for (let version = 0; version < 5; version++) {
      const start = performance.now();
      await repo.save({
        id: "large",
        expectedVersion: version || null,
        name: "Large",
        content: large,
        previews,
      });
      const stored = performance.now();
      const restored = await repo.load("large");
      originals.push(restored.content.originals.get(id)?.blob.size);
      opens.push(performance.now() - stored);
      saves.push(stored - start);
    }
    const binaries = await new Promise<number>((resolve, reject) => {
      const open = indexedDB.open("onyx-designs");
      open.onsuccess = () => {
        const db = open.result;
        const count = db.transaction("blobs").objectStore("blobs").count();
        count.onsuccess = () => {
          resolve(count.result);
          db.close();
        };
        count.onerror = () => reject(count.error);
      };
      open.onerror = () => reject(open.error);
    });
    return { size: image.size, originals, saves, opens, binaries };
  });
  expect(measurements.size).toBeGreaterThan(5 * 1024 * 1024);
  expect(measurements.originals).toEqual(Array(5).fill(measurements.size));
  expect(measurements.binaries).toBe(1);
  await testInfo.attach("indexeddb-milliseconds", {
    body: JSON.stringify(measurements),
    contentType: "application/json",
  });
});
