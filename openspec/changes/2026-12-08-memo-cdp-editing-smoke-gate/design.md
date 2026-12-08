# Design: Shared Zero-Dependency CDP Harness & 7-Probe Memo Editing Smoke Gate

## 1. Architecture & Axiom 97 DRY Consolidation
- `scripts/cdp-harness.mjs`: Single source of truth for ephemeral `dist/` static server, Chrome/Edge binary discovery, isolated temp profile lifecycle, native Node WebSocket CDP RPC client, and real mouse/keyboard input dispatchers (`mouseClick`, `mouseDrag`, `pressKey`, `pressShortcut`, `pressEnter`, `typeCharByChar`).
- `scripts/verify-toolbar-geometry.mjs`: Refactored to import `withHeadlessCdpSession` from `./cdp-harness.mjs` while preserving identical CLI flags and 21/21 probe behavior.
- `scripts/verify-memo-editing.mjs`: Executes 7 real headless Chromium probes against built `dist/` plus `--adversarial-test` falsification proving injected `draggable="true"` and `font-synthesis: none` regressions fail deterministically.

## 2. Axiom 85 Four-Dimensional Universality Proof (Class D Tooling)
1. **Context-Stripping Validity**: Every probe verifies universal rich-text/DOM invariants (`draggable="false"` during selection, `fontSynthesisStyle !== 'none'` for italic, zero line-split on link confirm, empty-editor shortcut survival, bare-first-line conservation, partial sub-range isolation, `beforeinput` double-Enter prevention).
2. **Irreducibility to Static Lint**: Computed font synthesis, mouse-drag hit-testing across card padding, and CDP `rawKeyDown`+`char`+`keyUp` event ordering require a real rendering engine.
3. **Universal Invariants**: Zero external npm dependencies, deterministic temp profile cleanup, zero port conflicts, adversarial falsification verified.
4. **>= 2 Orthogonal Verification Modes**: Standard green pass across all 7 probes + adversarial mutation mode (`--adversarial-test`) catching both injected faults.
