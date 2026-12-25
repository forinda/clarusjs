---
'clarusjs': minor
---

An island whose root is an `@if` chain, or another component, now takes what its parent passes (`id`, `role`, `data-*`, `aria-*`…) on the root it shows, the server's and the ones it renders in the browser (#825). It ships the passed attributes for that. They were dropped before.
