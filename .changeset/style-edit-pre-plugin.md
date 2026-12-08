---
"clarusjs": patch
---

In dev, an edit that changes only a component's `<style>` updates just its stylesheet even when another Vite plugin transforms `.tscl` files first, such as `@clarusjs/content`'s `highlightTemplates()`. Before, such an edit reloaded the page and lost island state.
