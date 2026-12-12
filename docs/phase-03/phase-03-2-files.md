# Phase 03.2 release inventory

These files comprise the Saved Designs release on `feat/design-studio-editor`, based on `76540b96bd9c938045e8c1f0a8df6882d7b9a61e`. The branch already contains the portable ONYX skills. The workstation owner retains the separate local `next.config.ts` edit. [Release verification](saved-designs-release.md)

## Portable projects and local storage

```text
src/modules/design-studio/projects/active-resources.ts
src/modules/design-studio/projects/ox-zip.ts
src/modules/design-studio/projects/project-archive.test.ts
src/modules/design-studio/projects/project-archive.ts
src/modules/design-studio/projects/project-copy.ts
src/modules/design-studio/projects/project-dialog.tsx
src/modules/design-studio/projects/project-feedback.tsx
src/modules/design-studio/projects/project-library.tsx
src/modules/design-studio/projects/project-paint.ts
src/modules/design-studio/projects/project-paths.ts
src/modules/design-studio/projects/project-render.ts
src/modules/design-studio/projects/project-repository.ts
src/modules/design-studio/projects/project-resources.ts
src/modules/design-studio/projects/project-session.ts
src/modules/design-studio/projects/project-thumbnails.tsx
src/modules/design-studio/projects/project-types.ts
src/modules/design-studio/projects/project-ui.css
src/modules/design-studio/projects/static-resources.json
src/modules/design-studio/projects/use-project-workspace.ts
```

## Document, canvas and camera

```text
src/modules/design-studio/editor/context-toolbar.tsx
src/modules/design-studio/editor/controller.ts
src/modules/design-studio/editor/decoration-surface.tsx
src/modules/design-studio/editor/document.ts
src/modules/design-studio/editor/editor-controls.tsx
src/modules/design-studio/editor/editor-surface.tsx
src/modules/design-studio/editor/garment-actions.css
src/modules/design-studio/editor/garment-actions.tsx
src/modules/design-studio/editor/garment-placement.test.ts
src/modules/design-studio/editor/garment-placement.ts
src/modules/design-studio/editor/seam-clips.ts
src/modules/design-studio/editor/seam-mapping.ts
src/modules/design-studio/editor/seam-paint.tsx
src/modules/design-studio/editor/text-fonts.ts
src/modules/design-studio/editor/text-layout.ts
src/modules/design-studio/editor/upload-policy.ts
src/modules/design-studio/editor/upload-repository.test.ts
src/modules/design-studio/editor/upload-repository.ts
src/modules/design-studio/editor/use-editor.ts
src/modules/design-studio/use-camera-navigation.ts
src/modules/design-studio/use-workspace-theme.ts
```

## Interface, home scrolling and localizations

```text
messages/ar.json
messages/en.json
src/app/[locale]/page.tsx
src/components/native-scroll-activity.tsx
src/modules/design-studio/components/asset-library.tsx
src/modules/design-studio/components/garment-image.tsx
src/modules/design-studio/components/inspector.tsx
src/modules/design-studio/components/mobile-menu.css
src/modules/design-studio/components/placement-inspector.tsx
src/modules/design-studio/components/studio-icon.tsx
src/modules/design-studio/components/studio-overlay-heading.tsx
src/modules/design-studio/components/studio-overlays.css
src/modules/design-studio/components/text-format-controls.tsx
src/modules/design-studio/components/text-inspector.tsx
src/modules/design-studio/components/text-library.tsx
src/modules/design-studio/components/text-tools.css
src/modules/design-studio/components/upload-library.tsx
src/modules/design-studio/components/vector-library.tsx
src/modules/design-studio/components/workflow-bar.tsx
src/modules/design-studio/components/workspace-chrome.css
src/modules/design-studio/components/workspace.tsx
src/modules/design-studio/studio-shell.tsx
src/modules/design-studio/studio.css
src/modules/landing/components/home-scrollbar.tsx
src/styles/refinements.css
src/styles/scrollbars.css
```

## Browser journeys and fixtures

```text
e2e/category-grid.spec.ts
e2e/design-project-repository.spec.ts
e2e/design-studio-advanced-transforms.spec.ts
e2e/design-studio-creation-inks.spec.ts
e2e/design-studio-creation-tools.spec.ts
e2e/design-studio-creative-panels.spec.ts
e2e/design-studio-decoration-surface.spec.ts
e2e/design-studio-draft-formatting.spec.ts
e2e/design-studio-editor.spec.ts
e2e/design-studio-final.spec.ts
e2e/design-studio-garment-placement.spec.ts
e2e/design-studio-interface.spec.ts
e2e/design-studio-library.spec.ts
e2e/design-studio-mobile-journeys.spec.ts
e2e/design-studio-mobile-menus.spec.ts
e2e/design-studio-overlay-motion.spec.ts
e2e/design-studio-page.spec.ts
e2e/design-studio-panel-layout.spec.ts
e2e/design-studio-project-render.spec.ts
e2e/design-studio-project-roundtrip.spec.ts
e2e/design-studio-rendering.spec.ts
e2e/design-studio-rigid-wrap.spec.ts
e2e/design-studio-saved-designs.spec.ts
e2e/design-studio-scrollbars.spec.ts
e2e/design-studio-shape-geometry.spec.ts
e2e/design-studio-shape-sheet.spec.ts
e2e/design-studio-text-properties.spec.ts
e2e/design-studio-ui-refinements.spec.ts
e2e/design-studio-uploads.spec.ts
e2e/design-studio-vectors.spec.ts
e2e/design-studio-workspace-refinement.spec.ts
e2e/fixtures/portable-design.ts
e2e/fixtures/project-render-samples.ts
e2e/footer.spec.ts
e2e/perimeter-menu.spec.ts
```

## Review artifacts

```text
docs/spikes/evidence/studio-projects/atelier-032.ox
docs/spikes/evidence/studio-projects/command-menu-and-hand.webp
docs/spikes/evidence/studio-projects/example-front-back.webp
docs/spikes/evidence/studio-projects/gallery/placed-text-effects.webp
docs/spikes/evidence/studio-projects/gallery/portable.webp
docs/spikes/evidence/studio-projects/gallery/save-feedback.webp
docs/spikes/evidence/studio-projects/gallery/saved-desktop.webp
docs/spikes/evidence/studio-projects/gallery/saved-phone.webp
docs/spikes/evidence/studio-projects/gallery/size-1024-640.webp
docs/spikes/evidence/studio-projects/gallery/size-1366-768.webp
docs/spikes/evidence/studio-projects/gallery/size-1440-900.webp
docs/spikes/evidence/studio-projects/gallery/size-1920-1080.webp
docs/spikes/evidence/studio-projects/gallery/size-320-568.webp
docs/spikes/evidence/studio-projects/gallery/size-375-667.webp
docs/spikes/evidence/studio-projects/gallery/size-390-844.webp
docs/spikes/evidence/studio-projects/gallery/size-430-932.webp
docs/spikes/evidence/studio-projects/gallery/size-740-360.webp
docs/spikes/evidence/studio-projects/gallery/size-768-1024.webp
docs/spikes/evidence/studio-projects/gallery/sleeves.webp
docs/spikes/evidence/studio-projects/gallery/text-before.webp
docs/spikes/evidence/studio-projects/gallery/text-format.webp
docs/spikes/evidence/studio-projects/gallery/text-keyboard.webp
docs/spikes/evidence/studio-projects/gallery/upload-after.webp
docs/spikes/evidence/studio-projects/home-classic-held.webp
docs/spikes/evidence/studio-projects/home-scrollbar-release.webp
docs/spikes/evidence/studio-projects/home-scrollbar.webp
docs/spikes/evidence/studio-projects/index.html
docs/spikes/evidence/studio-projects/missing-thumbnail.webp
docs/spikes/evidence/studio-projects/mobile-add.webp
docs/spikes/evidence/studio-projects/performance.json
docs/spikes/evidence/studio-projects/placement/after-controls.webp
docs/spikes/evidence/studio-projects/placement/ar-controls.webp
docs/spikes/evidence/studio-projects/placement/ar-selected.webp
docs/spikes/evidence/studio-projects/placement/before-controls.webp
docs/spikes/evidence/studio-projects/placement/clipped-after.webp
docs/spikes/evidence/studio-projects/placement/clipped-before.webp
docs/spikes/evidence/studio-projects/placement/horizontal-after.webp
docs/spikes/evidence/studio-projects/placement/horizontal-before.webp
docs/spikes/evidence/studio-projects/placement/vertical-after.webp
docs/spikes/evidence/studio-projects/placement/vertical-before.webp
docs/spikes/evidence/studio-projects/sample-inventory.json
docs/spikes/evidence/studio-projects/saved-release/README.md
docs/spikes/evidence/studio-projects/saved-release/design-alternatives.webp
docs/spikes/evidence/studio-projects/saved-release/empty.webp
docs/spikes/evidence/studio-projects/saved-release/first-save.webp
docs/spikes/evidence/studio-projects/saved-release/fullscreen-phone.webp
docs/spikes/evidence/studio-projects/saved-release/index.html
docs/spikes/evidence/studio-projects/saved-release/invalid-file.webp
docs/spikes/evidence/studio-projects/saved-release/landscape-phone.webp
docs/spikes/evidence/studio-projects/saved-release/project-menu.webp
docs/spikes/evidence/studio-projects/saved-release/recovery.webp
docs/spikes/evidence/studio-projects/saved-release/save-as-after.webp
docs/spikes/evidence/studio-projects/saved-release/save-as-before.webp
docs/spikes/evidence/studio-projects/saved-release/shelf-after.webp
docs/spikes/evidence/studio-projects/saved-release/shelf-before.webp
docs/spikes/evidence/studio-projects/saved-release/storage-error.webp
docs/spikes/evidence/studio-projects/saved-release/transfers.webp
```

## Architecture, format, verification and handoff

```text
docs/architecture/browser-design-storage.md
docs/architecture/decisions/0003-project-format.md
docs/architecture/design-documents.md
docs/development/codex-handoff.md
docs/phase-03/hoodie-placement-and-rendering.md
docs/phase-03/ox-format.md
docs/phase-03/phase-03-2-files.md
docs/phase-03/phase-03-2-progress.md
docs/phase-03/saved-designs-release.md
docs/phase-03/schemas/ox-manifest-v1.schema.json
docs/phase-03/security-review.md
```

## Repository configuration

```text
.gitignore
package-lock.json
```
