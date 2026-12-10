---
'@clarusjs/ui-primitives': minor
---

New: `dismiss(el, { focusOutside })` (#1240). Opt-in, for non-modal layers: focus moving outside the layer (Tab past
a popover) closes it with reason `'focus-outside'`, through the same cancelable `cl:dismiss` event. Focus moving into a
layer opened after it or onto an `exclude()`d element (its trigger) doesn't count; `focusOutside: (next) => boolean`
decides per element. `onDismiss`'s reason type gains `'focus-outside'`. dismiss.js is 455 B gzip (was 398 B); the
index, 3015 B (was 2967 B, budget 3072 B).
