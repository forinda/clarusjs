---
'@clarusjs/ui-primitives': minor
---

New part: `accordion.tscl` (#1243), an optional root around `accordion-item`s that adds the WAI-ARIA accordion's
keys between their headers: ↓ ↑ (wrapping; `[loop]="false"` stops at the ends), Home and End;
`orientation="horizontal"` uses → ← (mirrored right to left). Disabled items and a nested accordion's headers are
skipped; Enter and Space stay the browser's. It's a small island you opt into: `accordion-item` alone still ships no
JavaScript. `accordion-item` gains `[disabled]` (shut, out of the Tab order, `aria-disabled`, `data-disabled`) and an
`icon` slot in `data-part="accordion-icon"` that takes the browser marker's place.
