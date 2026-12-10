---
'clarusjs': patch
---

`clarusjs check` reports a signal shown in a `{{ }}` hole (#883 S5): a store imported from a `.ts` module and written `{{ todos }}` showed the signal object, not its value. The error says to read it with `.get()`, or for a writable store to bind it in the script with `shared()` (a `derived()` value, which `shared()` doesn't take, gets only the first). Any other value is still fine in a hole.
