---
'clarusjs': patch
---

A child component inside an island that, on an update, drops a nested island (an `@if` in it went false) releases that island right away: its effects, listeners and timers stop. Before, they ran on until some later island attached.
