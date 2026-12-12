# Browser-local designs and recovery

## Ownership

The Studio stores named designs in IndexedDB for the current browser profile and origin. A successful manual Save updates the same named record. Save As and Duplicate create independent identifiers. A recovery checkpoint has its own revision, parent design identifier and parent revision. A manual save and its recovery draft can share the same artwork. The editable ONYX document carries its registered front and back geometry. Camera, selection, panel layout, undo history and thumbnail pixels live outside that document.

The two-slot architecture applies to automatic recovery. The Saved library retains intentionally named designs until the owner deletes them or the browser removes site data. A third automatic draft requires an explicit choice of which existing draft to replace. The previous draft stays available until its replacement commits. An interrupted recovery write cannot replace a named design. Exporting a portable `.ox` provides a copy the user can keep outside browser storage. [Original two-slot agreement](design-documents.md#exactly-two-automatic-local-slots)

## Database version 1

The `onyx-designs` database uses five object stores.

| Store       | Key                              | Contents                                                                                                                 |
| ----------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `projects`  | Stable project ID                | Display name, optimistic storage revision, UTC modification time                                                         |
| `drafts`    | Stable draft ID                  | Recovery metadata, parent project and its last observed revision                                                         |
| `documents` | `projects/<id>` or `drafts/<id>` | Versioned ONYX document, upload names and library membership, resource paths, MIME types, lengths and SHA-256 references |
| `blobs`     | SHA-256 of exact source bytes    | Binary ArrayBuffer shared by all owners of those bytes                                                                   |
| `previews`  | Named project ID                 | Front and back thumbnail byte buffers and MIME types                                                                     |

The browser-facing repository returns typed Blobs. Using ArrayBuffers in the database also supports WebKit storage contexts that reject native Blob serialization. The repository can read Blob values from an earlier development build. Uploads removed from the picker while still referenced by artwork restore with the same library membership. Older records without that flag are visible in the picker.

Each side has an independent thumbnail. If that preview is missing or cannot decode, its card shows a localized garment silhouette. The other side, neighboring designs and the original editable document remain available.

Saving a document that still matches its clean checkpoint validates both existing PNGs and reuses the pair if each decodes at 384 × 192. A first save, an edited document or a damaged pair generates fresh thumbnails. A successful Save still advances the repository revision and modification time.

## Commit, copy and restore

Saving validates the canonical structure and original references before the write transaction. Immutable Blob instances reuse their computed SHA-256. A preparatory lookup reads keys only. The repository materializes buffers for missing binaries and checks again under the write lock. If another tab removes the last owner between these steps, it retries once with the bytes available.

A single read/write transaction checks the expected storage revision and commits the document, metadata, previews, binary references and any collections. The UI acknowledges Save after transaction completion. The multi-entry `byDigest` index tracks live document ownership across named designs and recovery drafts. Deleting the last owner releases the original in the same transaction. Duplicating a project validates its source and creates another independent owner.

Storage revisions protect against lost writes between tabs. A save of an existing project first reads its metadata. A stale writer receives the conflict before the editor decodes garment images or renders new thumbnails. The transaction checks the revision again so a concurrent edit during rendering remains protected. The user can open the current revision or save an independent copy. BroadcastChannel refreshes open libraries after commit when the browser supports it. Revision checks also apply with notifications unavailable.

Loading reads document and asset references from a consistent snapshot, verifies each binary's length and digest, and runs the canonical parser. The Studio validates the installed garment, catalog and font identities, then decodes uploads before installing a fresh controller. Restoration errors preserve the active editing session. An unrecognized newer database version returns a storage error. A future database version needs an explicit transactional upgrade. Clearing or downgrading an unknown database would destroy user work.

## Verification

Real IndexedDB tests cover a concurrent save conflict and cross-tab notice, named and recovery ownership, cancellation of an in-progress replacement, late quota failure, denied storage, a future database schema, digest corruption, and repeated large-source writes. Playwright exercises an isolated test origin through the same TypeScript repository used by the Studio. Browser test attachments record the size and five measured save/open durations for each engine. [Repository](../../src/modules/design-studio/projects/project-repository.ts) · [Storage tests](../../e2e/design-project-repository.spec.ts)

On December 5, 2026, all five cases passed on Windows Chromium and on Ubuntu Chromium, Firefox and WebKit. A synthetic 1600 × 1400 PNG occupied 7.3–7.4 MiB depending on the browser's encoder. After five save/open cycles, each database contained a single source binary. These timings cover repository work, including digest verification on open. Interactive thumbnail rendering and upload decoding are additional Studio operations.

| Browser          | First save | Subsequent four saves | Five verified opens |
| ---------------- | ---------: | --------------------: | ------------------: |
| Windows Chromium |      60 ms |              17–22 ms |            38–48 ms |
| Ubuntu Chromium  |      59 ms |              21–24 ms |            46–57 ms |
| Ubuntu Firefox   |     630 ms |                3–5 ms |            53–72 ms |
| Ubuntu WebKit    |     113 ms |               7–10 ms |            46–91 ms |
