## ADDED Requirements

### Requirement: Zero-Dependency Headless CDP Smoke Gate for Memo Real-Mouse Editing
The repository SHALL provide `pnpm run verify:memo` (`scripts/verify-memo-editing.mjs`) backed by a shared CDP harness (`scripts/cdp-harness.mjs`) that verifies real mouse drag-selection, computed italic synthesis, link Enter single-step undo, empty-memo shortcuts, checklist first-line conservation, 5-format stacking + partial clear, and `beforeinput` checklist Enter continuation against built `dist/`.

#### Scenario: Standard 7-probe smoke gate passes on clean build
- **WHEN** `pnpm run verify:memo` runs after `pnpm build`
- **THEN** all 7 headless Chromium CDP probes pass with exit code `0` and zero leaked browser processes

#### Scenario: Adversarial falsification catches injected regressions
- **WHEN** `pnpm run verify:memo -- --adversarial-test` injects `draggable="true"` on the memo card and `font-synthesis: none` on `.vk-memo-editor`
- **THEN** both probes deterministically fail on the injected mutations and the falsification check exits `0`
