# ADR 0003 — ONYX-owned editable document and portable package

**Implementation update, December 5, 2026.** Phase 03.2 implements the portable file as `.ox`, with a ZIP32 container, versioned manifest and canonical document v2. The Studio records garment placement in registered hoodie preview pixels. A supplier-approved physical mapping would need its own versioned calibration. Named browser designs and the two recovery slots use IndexedDB. The original recommendation below records the alternatives considered. [Format specification](../../phase-03/ox-format.md) · [Browser storage](../browser-design-storage.md)

Date: 2026-10-18. Status: **recommended; validate in Phase 02 before implementation**.

Confirmed constraints: versioned editable import/export, required assets, two browser-local projects and distinct preview/print artwork. Recommendation: canonical JSON with explicit physical coordinates and a ZIP `.onyx` transport containing manifest, document and original assets. IndexedDB stores canonical data/Blobs directly; it need not repeatedly compress ZIPs during autosave.

Compared alternatives: engine-native JSON couples saved work to a renderer and omits asset/font guarantees; JSON+Base64 is portable but grows bytes/memory; remote-only references fail offline portability and outlive signed URLs. A ZIP package adds decompression/schema/asset-validation complexity, so enforce budgets and treat every import as hostile data. Only embed licensed fonts; preserve editable source text even if production outlines are generated separately.

Approve only after round-trip/migration, corrupt-package rejection, offline restore, font fidelity and mobile memory experiments pass. The schema is a proposal, not a published file-format compatibility promise. See [document strategy](../design-documents.md) for policies and the spike for measurable evidence.
