---
'clarusjs': minor
---

`@transition` wraps an `@await` too: the pending content leaves as the promise settles and the `@then` or `@catch` content enters, with the same classes, options and hooks as around an `@if` (#909).
