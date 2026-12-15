---
'@clarusjs/ui': patch
---

A select draws its own arrow: a small caret in `--ui-muted`, inset from the right as its text is from the left, with room kept for it (`appearance: none`, two gradient halves, so no image and it follows the theme). The browser's arrow was a heavy black triangle against the right edge, out of balance with the text. Forced colours keep the system's arrow.
