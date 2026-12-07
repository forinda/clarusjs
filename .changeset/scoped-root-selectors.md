---
'clarusjs': patch
---

`<style scoped>`: a selector now matches the component's own top-level element too (#807). `.card {}` styles `<section class="card">`, as in Vue and Svelte, where it used to need `:scope.card` (which still works). The compiler adds `:where(:scope, :scope *)` to each selector without `:scope` or `&`, so the weight is what you write. A scoped `p {}` now also styles a top-level `<p>`.

`@keyframes` in a `<style scoped>` block are renamed for the component, with the `animation` and `animation-name` of its scoped blocks and a custom property they read (`--anim: spin` with `animation: var(--anim)`), so two components' `spin` no longer clash. Share keyframes from a `<style global>` block or a stylesheet.

The `scoped-root` lint rule is removed: what it reported now works.
