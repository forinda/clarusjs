---
"clarusjs": patch
---

`@transition` blocks work in a DOM test: happy-dom has no `document.getAnimations()`, which the runtime reads, so a transition failed the Vitest run with an unhandled error and made every enter and leave wait its 5 s cap. `render()` from `clarusjs/testing` now supplies one that finds no animations (the testing guide's `mount` helper does too) (#2186).
