---
'clarusjs': patch
---

Scoped styles and passed attributes (#825, #826):

- Content passed to a component tag anywhere in a template (inside an element, an `@if` or an `@for`), not only at its top level, gets the component's scope class, so its `<style scoped>` reaches it.
- A scope stops at another component's element by its `cl-c-` class, no longer at any class that merely contains `cl-c-` (`xcl-c-a`).
- A `[style]` object or array passed to a component whose root has a written `style` is merged as on an element, no longer rendered as `[object Object]`; `clarusjs check` accepts an object or an array there. A style passed to a component whose root binds `[style.x]` (an island too) is no longer dropped.
- A class written as text renders each class once and without stray spaces: a root's `class="box"` with `class="box"` passed by its parent is `box`, not `box … box`, and an empty `{{ }}` in a class leaves no leading or double space.
