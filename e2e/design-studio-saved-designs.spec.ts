import { openTool } from "./studio-panels";
import { test, expect, type Page } from "./browser-test";
import { selectMobileTab } from "./studio-controls";
import { studioImagesReady } from "./studio-images";
import { projectCopy } from "../src/modules/design-studio/projects/project-copy";
import english from "../messages/en.json";
import arabic from "../messages/ar.json";

const start = async (page: Page, locale = "en") => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/${locale}/design-studio`);
  await studioImagesReady(page);
  await expect(page.locator(".ds-canvas")).toHaveAttribute(
    "data-mobile",
    String((page.viewportSize()?.width ?? 1440) < 1000),
  );
};
const dialog = (page: Page) => page.locator(".ds-project-dialog:modal");
const library = (page: Page) => page.locator(".ds-project-library:visible");
const status = (page: Page) => page.locator(".ds-save-status").first();
async function showLibrary(page: Page) {
  if (await library(page).isVisible()) return library(page);
  if ((page.viewportSize()?.width ?? 1440) < 1000) await selectMobileTab(page, "saved");
  else await openTool(page, "saved");
  await expect(library(page)).toBeVisible();
  return library(page);
}
async function addArtwork(page: Page) {
  if (!(await page.locator(".ds-library-add:visible").count())) {
    if ((page.viewportSize()?.width ?? 1440) < 1000) await selectMobileTab(page, "artwork");
    else await openTool(page, "artwork");
  }
  await page.locator(".ds-library-add:visible").first().click();
}
async function submitName(page: Page, name: string) {
  await dialog(page).getByRole("textbox").fill(name);
  await dialog(page).locator("button[type=submit]").click();
  await expect(dialog(page)).toHaveCount(0);
}
async function firstSave(page: Page, name: string) {
  await page.locator(".ds-save").click();
  await submitName(page, name);
}

test("camera-only saves reuse both current thumbnails while document edits regenerate the pair", async ({
  page,
}) => {
  await start(page);
  await expect(page.locator(".ds-viewport[data-max-zoom]")).toBeAttached();
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    const fetchResource = window.fetch.bind(window);
    document.body.dataset.cottonReads = "0";
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes("/hoodies/fleece-v2/"))
        document.body.dataset.cottonReads = String(Number(document.body.dataset.cottonReads) + 1);
      return fetchResource(input, init);
    };
    document.body.dataset.thumbnailEncodes = "0";
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      if (!this.isConnected && this.width === 384 && this.height === 192)
        document.body.dataset.thumbnailEncodes = String(
          Number(document.body.dataset.thumbnailEncodes) + 1,
        );
      return original.call(this, callback, type, quality);
    };
  });
  const snapshot = () =>
    page.evaluate(async () => {
      const request = <T>(req: IDBRequest<T>) =>
        new Promise<T>((resolve, reject) => {
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
      const db = await request(indexedDB.open("onyx-designs"));
      try {
        const tx = db.transaction(["projects", "previews"], "readonly");
        const [rows, previews] = await Promise.all([
          request(tx.objectStore("projects").getAll()),
          request(tx.objectStore("previews").getAll()),
        ]);
        const hashes = await Promise.all(
          ["front", "back"].map(async (side) => {
            const hash = await crypto.subtle.digest("SHA-256", previews[0][side].bytes);
            return Array.from(new Uint8Array(hash)).join(",");
          }),
        );
        return { version: rows[0].version as number, modified: rows[0].modified as string, hashes };
      } finally {
        db.close();
      }
    });
  await addArtwork(page);
  await firstSave(page, "Thumbnail ownership");
  await expect(status(page)).toHaveText(english.designStudio.saveStates.saved);
  const first = await snapshot();
  await expect(page.locator("body")).toHaveAttribute("data-cotton-reads", "2");
  await expect(page.locator("body")).toHaveAttribute("data-thumbnail-encodes", "2");
  await page
    .getByRole("button", { name: english.designStudio.workspace.zoomIn, exact: true })
    .click();
  await page.keyboard.press("Control+s");
  await expect.poll(async () => (await snapshot()).version).toBe(first.version + 1);
  const second = await snapshot();
  expect(second.modified > first.modified).toBe(true);
  expect(second.hashes).toEqual(first.hashes);
  await expect(page.locator("body")).toHaveAttribute("data-thumbnail-encodes", "2");
  await openTool(page, "artwork");
  await page.locator(".ds-library-add:visible").nth(1).click();
  await page.keyboard.press("Control+s");
  await expect.poll(async () => (await snapshot()).version).toBe(second.version + 1);
  await expect(page.locator("body")).toHaveAttribute("data-thumbnail-encodes", "4");
  // Independent artwork snapshots reuse only the registered fabric pair.
  await expect(page.locator("body")).toHaveAttribute("data-cotton-reads", "2");
  expect((await snapshot()).hashes).not.toEqual(first.hashes);
});

test("save, reopen, rename, duplicate and delete preserve project identities and one clean edit session", async ({
  page,
}) => {
  const copy = projectCopy.en;
  const states = english.designStudio.saveStates;
  await start(page);
  await expect(status(page)).toHaveText(english.designStudio.notSaved);
  await addArtwork(page);
  await expect(status(page)).toHaveText(states.unsaved);
  await page.keyboard.press("Control+s");
  await expect(dialog(page).getByRole("textbox")).toHaveValue(copy.untitled);
  await expect(dialog(page).locator(".ds-project-dialog-context")).toContainText(copy.newBadge);
  await expect(dialog(page).locator(".ds-project-dialog-context")).toContainText(copy.unsavedBadge);
  await expect(dialog(page).locator(".ds-project-destination")).toContainText(copy.localCaption);
  await dialog(page).getByRole("textbox").fill("   ");
  await dialog(page).locator("button[type=submit]").click();
  await expect(dialog(page).getByRole("alert")).toHaveText(copy.nameInvalid);
  const originalName = "شعار Studio";
  await submitName(page, originalName);
  await expect(status(page)).toHaveText(states.saved);
  await page.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction;
    const reads: string[] = [];
    IDBDatabase.prototype.transaction = function (...args: Parameters<IDBDatabase["transaction"]>) {
      if (this.name === "onyx-designs" && (args[1] ?? "readonly") === "readonly") {
        reads.push(...(typeof args[0] === "string" ? [args[0]] : args[0]));
        document.body.dataset.shelfReads = JSON.stringify(reads);
      }
      return transaction.apply(this, args);
    };
  });
  const panel = await showLibrary(page);
  const original = panel.locator(".ds-project-card").filter({ hasText: originalName });
  await expect(original.locator(".ds-project-thumbs img")).toHaveCount(2);
  const id = await original.getAttribute("data-project-id");
  await expect
    .poll(() =>
      original
        .locator("img")
        .evaluateAll((images) =>
          images.every(
            (i) =>
              i instanceof HTMLImageElement &&
              i.complete &&
              i.currentSrc.startsWith("blob:") &&
              i.naturalWidth === 384 &&
              i.naturalHeight === 192,
          ),
        ),
    )
    .toBe(true);
  const reads: string[] = JSON.parse(
    (await page.locator("body").getAttribute("data-shelf-reads")) ?? "[]",
  );
  expect(reads).toContain("previews");
  expect(reads).not.toContain("blobs");
  expect(reads).not.toContain("documents");
  await original.locator(".ds-project-more").press("ArrowDown");
  await expect(original.getByRole("menuitem", { name: copy.rename, exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(original.locator(".ds-project-more")).toBeFocused();
  await original.locator(".ds-project-more").click();
  await original.getByRole("menuitem", { name: copy.rename, exact: true }).click();
  await submitName(page, "Renamed");
  const renamed = panel.locator(`[data-project-id="${id}"]`);
  await expect(renamed.locator("strong")).toHaveText("Renamed");
  await renamed.locator(".ds-project-more").click();
  await renamed.getByRole("menuitem", { name: copy.duplicate, exact: true }).click();
  await submitName(page, "Independent");
  const fork = panel.locator(".ds-project-card").filter({ hasText: "Independent" });
  await expect(fork).toBeVisible();
  expect(await fork.getAttribute("data-project-id")).not.toBe(id);
  await fork.locator(".ds-project-more").click();
  await fork.getByRole("menuitem", { name: copy.remove, exact: true }).click();
  await dialog(page).getByRole("button", { name: copy.cancel, exact: true }).click();
  await expect(fork).toBeVisible();
  await fork.locator(".ds-project-more").click();
  await fork.getByRole("menuitem", { name: copy.remove, exact: true }).click();
  await dialog(page).locator("button[type=submit]").click();
  await expect(fork).toHaveCount(0);
  await expect(renamed).toHaveCount(1);
  await page.reload();
  await studioImagesReady(page);
  await showLibrary(page);
  await renamed.locator(".ds-project-open").click();
  await expect(status(page)).toHaveText(states.saved);
  await expect(page.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
  await expect(page.locator(".ds-object-hit")).toHaveCount(1);
  await addArtwork(page);
  await expect(status(page)).toHaveText(states.unsaved);
  await page.locator(".ds-workspace-actions .ds-history button:visible").first().click();
  await expect(status(page)).toHaveText(states.saved);
});

test("edits made during Save remain dirty and a failed write leaves the previous saved version available", async ({
  page,
}) => {
  const states = english.designStudio.saveStates;
  await start(page);
  // The initial naming prompt now shows the finished snapshot. Hold encoding
  // on the next save, while the editor is available for concurrent changes.
  await firstSave(page, "Race");
  await expect(status(page)).toHaveText(states.saved);
  await addArtwork(page);
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      if (
        !this.isConnected &&
        document.querySelector('.ds-save[aria-busy="true"]') &&
        !document.body.dataset.holdingSave
      ) {
        document.body.dataset.holdingSave = "true";
        document.addEventListener(
          "test-release-save",
          () => original.call(this, callback, type, quality),
          { once: true },
        );
        return;
      }
      original.call(this, callback, type, quality);
    };
  });
  await page.keyboard.press("Control+s");
  await expect(page.locator("body")).toHaveAttribute("data-holding-save", "true");
  await expect(status(page)).toHaveText(states.saving);
  await page.keyboard.press("Control+s");
  await addArtwork(page);
  await page.evaluate(() => document.dispatchEvent(new Event("test-release-save")));
  await expect(status(page)).toHaveText(states.unsaved);
  await expect(page.locator(".ds-object-hit")).toHaveCount(2);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore["put"]>) {
      if (this.name === "previews") {
        document.body.dataset.quotaWriteAttempted = "true";
        IDBObjectStore.prototype.put = put;
        throw new DOMException("Test quota", "QuotaExceededError");
      }
      return put.apply(this, args);
    };
  });
  await page.keyboard.press("Control+s");
  // Rendering and encoding both edited sides precedes the atomic write. Observe the
  // fault at its source before measuring the editor's response to a quota failure.
  await expect(page.locator("body")).toHaveAttribute("data-quota-write-attempted", "true", {
    timeout: 30_000,
  });
  await expect(status(page)).toHaveText(states.failed);
  await expect(page.locator(".ds-project-notice")).toContainText(projectCopy.en.quota);
  await expect(
    page.locator(".ds-project-notice").getByRole("button", { name: projectCopy.en.exportShort }),
  ).toBeEnabled();
  const panel = await showLibrary(page);
  const card = panel.locator(".ds-project-open");
  await expect(card).toHaveCount(1);
  await card.click();
  await expect(dialog(page)).toHaveAccessibleName(projectCopy.en.dirty);
  await dialog(page).getByRole("button", { name: projectCopy.en.cancel, exact: true }).click();
  await expect(page.locator(".ds-object-hit")).toHaveCount(2);
  await card.click();
  await dialog(page).getByRole("button", { name: projectCopy.en.discard, exact: true }).click();
  await expect(page.locator(".ds-object-hit")).toHaveCount(1);
  await expect(status(page)).toHaveText(states.saved);
});

test("the replacement dialog owns cancellation throughout the opening notice exit", async ({
  page,
}) => {
  await start(page);
  await addArtwork(page);
  await firstSave(page, "Original");
  await expect(status(page)).toHaveText(english.designStudio.saveStates.saved);
  const saved = page.locator('.ds-project-notice[data-tone="success"]');
  await saved.getByRole("button", { name: projectCopy.en.close, exact: true }).click();
  await expect(saved).toHaveCount(0);
  await addArtwork(page);
  const card = (await showLibrary(page)).locator(".ds-project-open");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  // An instantaneous role query can miss a progress action that was briefly
  // reparented into the native dialog during its entrance.
  const watcher = await page.evaluateHandle(() => {
    const seen: string[] = [];
    const observer = new MutationObserver(() => {
      const notice = document.querySelector(".ds-project-dialog:modal .ds-project-notice");
      if (notice) seen.push(notice.textContent ?? "");
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return { seen, observer };
  });
  await card.click();
  const prompt = dialog(page);
  await expect(prompt).toHaveAccessibleName(projectCopy.en.dirty);
  const cancel = prompt.getByRole("button", { name: projectCopy.en.cancel, exact: true });
  await expect(cancel).toHaveCount(1);
  await cancel.click();
  await expect(prompt).toHaveCount(0);
  const intrusions = await watcher.evaluate(({ seen, observer }) => {
    observer.disconnect();
    return [...new Set(seen)];
  });
  await watcher.dispose();
  expect(intrusions).toEqual([]);
  await expect(page.locator(".ds-object-hit")).toHaveCount(2);
  await expect(status(page)).toHaveText(english.designStudio.saveStates.unsaved);
});

test("a stale tab retains its edits, receives a conflict on Save and can keep an independent copy", async ({
  context,
  page,
}) => {
  const copy = projectCopy.en,
    states = english.designStudio.saveStates;
  await start(page);
  await addArtwork(page);
  await firstSave(page, "Shared");
  await expect(status(page)).toHaveText(states.saved);
  const other = await context.newPage();
  await start(other);
  const panel = await showLibrary(other);
  await panel.locator(".ds-project-open").click();
  await expect(status(other)).toHaveText(states.saved);
  await page.bringToFront();
  await addArtwork(page);
  await page.keyboard.press("Control+s");
  await expect(status(page)).toHaveText(states.saved);
  await other.bringToFront();
  await addArtwork(other);
  const previewRequests: string[] = [];
  other.on("request", (request) => {
    if (request.resourceType() === "fetch" && request.url().includes("/hoodies/"))
      previewRequests.push(request.url());
  });
  await other.keyboard.press("Control+s");
  await expect(status(other)).toHaveText(states.failed);
  await expect(other.locator(".ds-project-notice")).toContainText(copy.conflict);
  expect(previewRequests).toEqual([]);
  await other
    .locator(".ds-project-notice")
    .getByRole("button", { name: copy.saveAs, exact: true })
    .click();
  await expect(dialog(other).locator(".ds-project-dialog-context img")).toHaveCount(1);
  await expect(dialog(other).locator(".ds-project-dialog-context img")).toHaveAttribute(
    "alt",
    copy.back,
  );
  await expect(dialog(other).locator(".ds-project-dialog-context")).toContainText(
    copy.unsavedBadge,
  );
  await submitName(other, "Fork");
  await expect(status(other)).toHaveText(states.saved);
  await showLibrary(other);
  await expect(panel.locator(".ds-project-card")).toHaveCount(2);
  await showLibrary(page);
  await expect(library(page).locator(".ds-project-card")).toHaveCount(2);
});

test("Arabic phone restores its recovery draft after reopening and leaves its last manual save intact", async ({
  context,
  page,
}) => {
  const copy = projectCopy.ar,
    states = arabic.designStudio.saveStates;
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page, "ar");
  await addArtwork(page);
  await expect(page.locator(".ds-sheet-close")).toBeHidden();
  await firstSave(page, "نسخة ثابتة");
  await expect(status(page)).toHaveText(states.saved);
  await addArtwork(page);
  const panel = await showLibrary(page);
  await expect(panel.locator("[data-draft-id]")).toHaveCount(1);
  await expect(panel.locator(".ds-recovery-card .ds-project-side img")).toHaveCount(2);
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve) => {
          const open = indexedDB.open("onyx-designs");
          open.onsuccess = () => resolve(open.result);
        });
        const query = db.transaction("drafts").objectStore("drafts").getAll();
        const dirty = await new Promise<boolean>((resolve) => {
          query.onsuccess = () => resolve(query.result[0]?.clean === false);
        });
        db.close();
        return dirty;
      }),
    )
    .toBe(true);
  await page.close();
  const reopened = await context.newPage();
  await reopened.setViewportSize({ width: 390, height: 844 });
  await start(reopened, "ar");
  await expect(reopened.locator(".ds-project-notice")).toContainText(copy.restored);
  const next = await showLibrary(reopened);
  await expect(next.locator(".ds-project-drafts")).toContainText(copy.active);
  await expect(reopened.locator(".ds-object-hit")).toHaveCount(2);
  await expect(status(reopened)).toHaveText(states.unsaved);
  await expect(reopened.locator(".ds-page")).toHaveAttribute("data-undo-count", "0");
  await showLibrary(reopened);
  await next.locator(".ds-project-open").click();
  await dialog(reopened).getByRole("button", { name: copy.discard, exact: true }).click();
  await expect(reopened.locator(".ds-object-hit")).toHaveCount(1);
  await expect(status(reopened)).toHaveText(states.saved);
});

test("automatic recovery rotates distinct designs, retains an intentional blank and skips broken data", async ({
  page,
}) => {
  const copy = projectCopy.en;
  await start(page);
  const shelf = await showLibrary(page);
  await expect(shelf.locator("[data-draft-id]")).toHaveCount(0);
  const newDesign = async () => {
    await showLibrary(page);
    await shelf.getByRole("button", { name: copy.create }).click();
    await dialog(page).getByRole("button", { name: copy.discard, exact: true }).click();
    await expect(page.locator(".ds-object-hit")).toHaveCount(0);
  };
  const rows = shelf.locator("[data-draft-id]");
  await addArtwork(page);
  await showLibrary(page);
  await expect(rows).toHaveCount(1);
  const first = await rows.first().getAttribute("data-draft-id");
  await newDesign();
  await addArtwork(page);
  await showLibrary(page);
  await expect(rows).toHaveCount(2);
  const second = await rows.first().getAttribute("data-draft-id");
  await newDesign();
  // One isolated quota fault must leave both committed designs intact.
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore["put"]>) {
      if (this.name === "drafts") {
        IDBObjectStore.prototype.put = put;
        throw new DOMException("Test quota", "QuotaExceededError");
      }
      return put.apply(this, args);
    };
  });
  await addArtwork(page);
  const warning = page.locator('.ds-project-notice[data-tone="warning"]');
  await expect(warning).toContainText(copy.draftFailed);
  await expect(warning.getByRole("button", { name: copy.exportShort })).toBeEnabled();
  await warning.getByRole("button", { name: copy.close }).press("Enter");
  await showLibrary(page);
  await expect(rows.first()).toHaveAttribute("data-draft-id", second!);
  await expect(rows.nth(1)).toHaveAttribute("data-draft-id", first!);
  await addArtwork(page);
  await showLibrary(page);
  await expect(rows.first()).not.toHaveAttribute("data-draft-id", second!);
  await expect(shelf.locator('[data-draft-id="' + first + '"]')).toHaveCount(0);
  await addArtwork(page);
  await showLibrary(page);
  await expect(rows.nth(1)).toHaveAttribute("data-draft-id", second!);
  await expect(rows).toHaveCount(2);
  await expect(rows.locator("img")).toHaveCount(4);
  await expect(page.locator(".ds-object-hit")).toHaveCount(3);
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve) => {
          const open = indexedDB.open("onyx-designs");
          open.onsuccess = () => resolve(open.result);
        });
        const query = db.transaction("documents").objectStore("documents").getAll();
        const committed = await new Promise<boolean>((resolve) => {
          query.onsuccess = () =>
            resolve(query.result.some((d) => d.project.sides.back.layerOrder.length === 3));
        });
        db.close();
        return committed;
      }),
    )
    .toBe(true);
  await page.reload();
  await expect(page.locator(".ds-object-hit")).toHaveCount(3);
  const toast = page.locator(".ds-project-notice");
  await expect(toast).toHaveCount(1);
  await expect(toast).toContainText(copy.restored);
  await toast.getByRole("button", { name: copy.blank }).click();
  await expect(page.locator(".ds-object-hit")).toHaveCount(0);
  await page.reload();
  await showLibrary(page);
  await expect(rows).toHaveCount(2);
  await expect(toast).toHaveCount(0);
  await rows.last().locator(".ds-project-more").click();
  await rows.last().getByRole("menuitem", { name: copy.remove }).click();
  await expect(dialog(page)).toHaveAccessibleName(copy.discardDraft);
  await page.keyboard.press("Escape");
  await expect(rows).toHaveCount(2);
  await rows.first().getByRole("button", { name: copy.recover }).click();
  await expect(page.locator(".ds-object-hit")).toHaveCount(3);
  // Only damage the synthetic newest snapshot in this test's fresh database.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open("onyx-designs");
      open.onsuccess = () => resolve(open.result);
    });
    const tx = db.transaction(["drafts", "documents"], "readwrite");
    const rows = tx.objectStore("drafts").getAll();
    rows.onsuccess = () =>
      tx
        .objectStore("documents")
        .delete("drafts/" + rows.result.sort((a, b) => b.modified.localeCompare(a.modified))[0].id);
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
    });
    db.close();
  });
  await page.reload();
  await expect(toast).toContainText(copy.fallback);
  await expect(page.locator(".ds-object-hit")).toHaveCount(1);
  await addArtwork(page);
  await expect(toast.getByRole("button", { name: copy.blank })).toHaveCount(0);
});

test("a missing thumbnail leaves both the affected design and healthy neighboring cards usable", async ({
  page,
}, testInfo) => {
  await start(page);
  await addArtwork(page);
  await firstSave(page, "Original");
  await expect(status(page)).toHaveText(english.designStudio.saveStates.saved);
  const panel = await showLibrary(page);
  const original = panel.locator(".ds-project-card").filter({ hasText: "Original" });
  await original.locator(".ds-project-more").click();
  await original.getByRole("menuitem", { name: projectCopy.en.duplicate, exact: true }).click();
  await submitName(page, "Missing previews");
  const fork = panel.locator(".ds-project-card").filter({ hasText: "Missing previews" });
  await expect(fork).toBeVisible();
  const id = await fork.getAttribute("data-project-id");
  await page.evaluate(
    (id) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("onyx-designs");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result,
            tx = db.transaction("previews", "readwrite");
          tx.objectStore("previews").delete(id!);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onabort = () => reject(tx.error);
        };
      }),
    id,
  );
  await page.reload();
  await studioImagesReady(page);
  await showLibrary(page);
  await expect(original.locator(".ds-project-thumbs img")).toHaveCount(2);
  await expect(fork.getByRole("img", { name: "Front · Preview unavailable" })).toBeVisible();
  await expect(fork.getByRole("img", { name: "Back · Preview unavailable" })).toBeVisible();
  await testInfo.attach("missing-preview-card", {
    body: await fork.screenshot(),
    contentType: "image/png",
  });
  await fork.locator(".ds-project-open").click();
  await expect(status(page)).toHaveText(english.designStudio.saveStates.saved);
  await expect(page.locator(".ds-object-hit")).toHaveCount(1);
});

test("the device library distinguishes a pending read, an empty shelf and an invalid portable file", async ({
  page,
}) => {
  const copy = projectCopy.en;
  await start(page);
  // Hold a real writer transaction so the shelf's first IndexedDB read cannot finish yet.
  await expect
    .poll(() =>
      page.evaluate(async () =>
        (await indexedDB.databases()).some((db) => db.name === "onyx-designs" && db.version === 1),
      ),
    )
    .toBe(true);
  await page.evaluate(
    () =>
      new Promise<void>((ready, reject) => {
        const request = indexedDB.open("onyx-designs");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const transaction = db.transaction("projects", "readwrite");
          const store = transaction.objectStore("projects");
          function hold() {
            if (document.body.dataset.releaseShelf !== "true") store.count().onsuccess = hold;
          }
          hold();
          transaction.oncomplete = () => db.close();
          ready();
        };
      }),
  );
  const shelf = await showLibrary(page);
  await expect(shelf.getByRole("status")).toHaveText(copy.load);
  await expect(shelf.locator(".ds-project-empty")).toHaveCount(0);
  await page.evaluate(() => {
    document.body.dataset.releaseShelf = "true";
  });
  await expect(shelf.locator(".ds-project-empty")).toContainText(copy.emptyTitle);
  await shelf.locator("input[type=file]").setInputFiles({
    name: "incomplete.ox",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("ONYX"),
  });
  await expect(page.locator(".ds-project-notice").getByRole("alert")).toHaveText(copy.corrupt);
  await expect(status(page)).toHaveText(english.designStudio.notSaved);
  await expect(shelf.locator(".ds-project-card")).toHaveCount(0);
});

test.describe("touch save dialog", () => {
  test.use({ hasTouch: true });
  test("Arabic naming keeps its actions reachable with a short keyboard-sized viewport", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 740, height: 360 });
    await start(page, "ar");
    await page.locator(".ds-save").tap();
    const form = dialog(page);
    const input = form.getByRole("textbox");
    await input.focus();
    await page.setViewportSize({ width: 740, height: 235 });
    await input.fill("دمشق · ليلة الشتاء");
    await expect(form).toHaveCSS("width", "544px");
    for (const button of await form.getByRole("button").all()) {
      expect(
        await button.evaluate((element) => {
          const r = element.getBoundingClientRect();
          return (
            r.height >= 44 &&
            r.width >= 44 &&
            element.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
          );
        }),
      ).toBe(true);
    }
    await form.locator("[type=submit]").tap();
    await expect(status(page)).toHaveText(arabic.designStudio.saveStates.saved);
    const savedNotice = page.locator(
      '.ds-project-notice[data-tone="success"][data-phase="visible"]',
    );
    await expect(savedNotice.getByRole("status")).toHaveText(projectCopy.ar.saved);
    const dismiss = savedNotice.getByRole("button", {
      name: projectCopy.ar.close,
    });
    const box = await dismiss.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await dismiss.tap();
  });
});
