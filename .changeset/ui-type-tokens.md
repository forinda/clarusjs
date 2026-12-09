---
'@clarusjs/ui': minor
---

New type tokens, and `--ui-font-size` in rem. `--ui-font-size` is now `0.875rem` instead of `14px`: the same at the
browser's default, larger or smaller for readers who changed theirs. New: `--ui-type-ratio` (1.2), `--ui-text-xs`,
`-sm`, `-md`, `-lg`, `-xl`, `-2xl`, `--ui-leading-tight` / `-normal` and `--ui-weight-regular` / `-medium` /
`-semibold` / `-bold`; every rule reads them instead of `calc(var(--ui-font-size) ± Npx)` and literal weights.
Visibly: fewer sizes. Large controls' text and dialog and sheet titles are 16.8px (was 16 and 18), dialog body text is
14px (was 15), and the smallest labels are 12px (was 11 and 12). Labels, descriptions and errors stay 13px.
