---
'clarusjs': patch
---

An `@if` branch no longer re-evaluates its bindings with new state just before its condition removes it (#1559). When one handler writes both what a branch reads and the `@if`'s condition, the `@if` updates first, whatever order the writes came in, so a condition that guards the branch (`@if (open) { {{ cur!.name }} }` with `cur = undefined; open = false`) no longer throws. An effect created inside another effect's run now always updates after the effect that created it; if that effect throws while it updates, the inner one still takes its own update.
