---
'clarusjs': patch
---

In development, an `@if` whose branch at attach differs from the server's (state the browser sees differently: a store, a derived value) warns when replacing it loses a field the visitor had typed into or focused while the island loaded (#1114). The same branch was already kept as the server rendered it, with what was typed and focus.
