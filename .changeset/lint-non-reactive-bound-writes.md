---
'clarusjs': patch
---

The `non-reactive-update` lint rule no longer counts a handler's write inside a block that binds the name (`@then (n)`, `@catch (n)`, a `@for` row or its `let` aliases, a slot fill's parameters) as a write to the script's `let n`: there `n` is the block's own.
