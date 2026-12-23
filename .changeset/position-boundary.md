---
'@clarusjs/ui-primitives': minor
---

`position()` takes a `boundary` (#1258): an element, or a function that returns a rect, to flip, clamp and size `--available-width` and `--available-height` within instead of the window, and `padding` to keep from its edges. A popover inside a scrolling panel, a dialog or a demo stage flips inside it. Without the option, nothing changes.
