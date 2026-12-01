---
name: onyx-release
description: Prepare or review an ONYX release, audit Git and asset integrity, diagnose GitHub Actions, and verify an authorized commit, PR, push, merge, or deployment.
---

# ONYX release preparation

1. Inspect the actual branch, upstream, worktree, staged diff, unstaged diff, and untracked paths. Preserve existing work and stage only explicitly in-scope paths when authorized. Check that release changes contain intended source and evidence and exclude credentials, local configuration, temporary artifacts, and customer artwork.
2. Review dependency and lockfile diffs, any upload or asset trust changes, and source-asset integrity. Consult the current [Studio security review](../../../docs/phase-03/security-review.md) and run the relevant catalog and upload integrity tests. Review untrusted file signatures, decoded dimensions, resource caps, SVG and remote URL handling, and credential scope when those surfaces change.
3. Run `npm run check` and the relevant production Playwright regression, using the existing workflow in `.github/workflows/quality.yml` as the CI reference. Associate evidence with the actual commit or worktree. Diagnose CI with the matching workflow run, job logs, environment and failing check. Prefer existing authenticated GitHub tooling and redact secrets from logs.
4. Review the final staged patch and prepare a commit description that states the change and verification. Before a remote write, verify the authenticated repository identity and scoped permission, target branch, and action authorization. Require explicit user authorization before committing, pushing, merging, or deploying and before opening a PR. This skill grants no publication authority.
5. After an authorized action, verify the published target and CI outcomes for the exact revision. Record pending or failing checks and the evidence needed to reproduce them.
