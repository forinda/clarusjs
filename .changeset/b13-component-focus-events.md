---
'clarusjs': patch
---

`(focus)`, `(blur)`, `(mouseenter)` and `(mouseleave)` on a component tag (`<field (focus)="…" />`) now fire (#825). These events don't bubble, so the island's listener never heard them. `(focus)` and `(blur)` fire when any element the component renders gains or loses focus (`$event` is the `focusin` or `focusout` event); `(mouseenter)`, `(mouseleave)`, `(pointerenter)` and `(pointerleave)` fire once for the component's own root, not again for the elements inside it. Bubbling events such as `(click)` are unchanged.
