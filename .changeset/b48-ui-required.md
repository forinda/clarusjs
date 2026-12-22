---
'@clarusjs/ui': minor
---

New: a required field marks its label. A field or select whose control has `required` or `aria-required="true"` shows a `*` after its label, in the new `--ui-required` token (the danger colour unless you set it). The marker is decoration with no spoken text: the control's own required state is what assistive tech announces (#1760).
