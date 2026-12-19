# Design

## Three-way split

| Layer | Content |
|---|---|
| Engine primitives | None |
| Pluggable schema | None — no fields, no config |
| Fixtures | Existing docs suites must stay green; absence verified by source scan + browser acceptance |

## Class A–D

- No L2 change. This is a Class C boundary presentation removal (L4): a decorative surface element is deleted; no policy, mapping, or algorithm is introduced.

## Universality proof

1. **Context stripping**: Delete the sample document; the rule still holds — a hint-only element with zero unique capability should not permanently occupy editor space.
2. **Non-externalizable**: N/A — pure deletion of one JSX element in the component that owns it; nothing to externalize.
3. **Invariant**: Paragraph creation capability is unchanged; only one of several equivalent entry points (and the only purely decorative one) disappears.
4. **Orthogonal scenarios**: (a) document with blocks — Enter in last block still appends; (b) empty document — first-line hint still guides input; (c) slash menu — unchanged.

## Examples

- Positive: last block focused, press Enter → new paragraph appears; no placeholder below.
- Positive: block menu insert / `/` menu → new block inserted as before.
- Anti-example: clicking empty space below the last block must NOT be relied on anymore (by design — full removal); the editor bottom simply ends after the backlinks panel.

## Construction risks flagged for Step 3

- The placeholder button is the only caller passing an empty block id fallback (`blocks[blocks.length - 1]?.id || ''`); deleting it must not leave `handleInsertBelow` unused — it still has block-editor callers (verified by scan).
- Keep the surrounding `!loading` guard and `BacklinksPanel`; delete only the `<button>`.
