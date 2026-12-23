---
'clarusjs': minor
---

A `<slot>` in an island can have fallback content, shown when nothing fills it (#1263). The server picks it, as it renders a fill, so it must be fixed: plain content, with no state, inputs or events (the compiler says so if not). For fallback that changes, use `@if (!$slots.name) { … }` beside the slot.
