---
'@clarusjs/ui': patch
---

Sizing on the control scale. `--ui-control-sm|md|lg` are clamped with `max(24px, …)`, so a dense `--ui-space` (the
builder's Compact, 3px) no longer makes small controls 22.5px, under the 24px target size (WCAG 2.5.8). Tabs sit on
`--ui-control-md` (36px; were about 34px from padding and line-height). Switch (36×20, 16px knob) and checkbox and
radio (18px) geometry now follow `--ui-space`: the same sizes at 4px, and they scale with density. In the
ui.clarusjs.com registry, the link-variant button keeps a 24px minimum height (was 0).
