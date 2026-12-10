---
'@clarusjs/ui-primitives': minor
---

New part: `slider.tscl` (#1216), one thumb or two for a range. Each thumb is a native `<input type="range">`, so the
keys (arrows, PageUp/PageDown, Home/End), dragging, the form value and the ARIA work before any JavaScript. Bind
`[(value)]` for one thumb or `[(range)]` (`[low, high]`) for two; the island keeps a range's thumbs `gap` apart and
never crossed, moves the nearer one to a press on the track, and sets `--ui-slider-lo` / `--ui-slider-hi` on the root
(percentages, for the fill). Props `id`, `label`, `min`, `max`, `step`, `name` (a range sends two values under it),
`disabled`, `gap`, `marks`, `readout`, `format` (Intl.NumberFormat options, also each thumb's `aria-valuetext`),
`locale`, `thumbLabels`; `(change)` on commit. The root has `data-range`, `data-disabled` and `data-dragging`.
