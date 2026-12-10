---
'@clarusjs/ui': patch
---

Every selector now weighs nothing, as the README promises: a part's state attributes (`[aria-selected]`, `[data-highlighted]`, `[aria-pressed]`, `[data-type]`…) and the elements inside it (the switch's `input`, the sidebar's links) moved inside `:where()`, so a rule of yours at any weight overrides them. Only pseudo-classes (`:hover`, `:focus-visible`, `:checked`…) and pseudo-elements (`::after`) still add their own weight, so the focus ring and other states keep winning over a part's resting look (#828).

The look is unchanged. The hover rules of toggles, editor tools and sidebar links now skip the pressed or current item (which kept its own look on hover before, too), and in forced colours the focus ring is CanvasText on every part, set in the focus rules themselves.
