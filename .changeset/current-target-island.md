---
'clarusjs': patch
---

`$event.currentTarget` in a handler is the element the handler is on, as `clarusjs check` types it, not the island the handler is delegated to: `$event.currentTarget.value` on an `<input>` passed the check and threw at runtime. It reads the element while the handlers on that element run, including ones that throw and `.once` ones, and the island again for the island's own listeners; after dispatch it is `null`, as for any event.
