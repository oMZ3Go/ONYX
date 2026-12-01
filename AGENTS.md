<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# ONYX development

- Start with `docs/development/codex-handoff.md` when resuming Studio work. Confirm the branch, working tree, and relevant source and evidence. Treat plans and historical test results as dated records.
- Keep canonical project objects, transforms, layer order, and history in the ONYX editor model. Konva is the render and interaction adapter. Keep camera, DPR, selection, and workspace preferences separate from the document. Preserve original artwork, uploads, and garment assets.
- For interface changes support Arabic RTL, English LTR, light and dark themes, keyboard access, and touch. Physical garment sides and geometry retain their meaning in either language.
- Keep customer artwork and credentials out of Git and test artifacts. Preserve upload limits, byte validation, and local-original ownership. Review `docs/phase-03/security-review.md` when touching upload or asset handling.
- Use the Node and npm versions declared in `.nvmrc` and `package.json`. Run focused checks while editing and `npm run check` for a release candidate. Add the relevant `npm run test:e2e -- <spec>` for Studio behavior and use a fresh `npm run build` before production browser checks.
- Load the matching skill in `.agents/skills/` when working on UI design, mobile UX, canvas engineering, visual testing, or release preparation. Use the handoff and working source to recover context for the task at hand.
- Stay within the requested scope. Preserve existing tracked and untracked work. Commit, push, merge, or deploy only with explicit user authorization for the action.
