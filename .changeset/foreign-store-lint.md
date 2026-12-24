---
'clarusjs': minor
---

A new lint rule, `foreign-store` (a warning): an island's template that reads another library's store through a name its `<script>` imports (`{{ counter.getState().n }}`, a Preact or Vue signal's `.value`, `.get()`, `.getSnapshot()`). Nothing subscribes to it, so it shows the server's value and never updates; the rule says to make it a signal with `shared(from(…))` from `clarusjs/interop` (#884).
