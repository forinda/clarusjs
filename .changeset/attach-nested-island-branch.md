---
'clarusjs': patch
---

When an island first attaches in the browser, a keyed `@for` item whose `@if` now picks another component shows that component (#1455). Before, if the server had rendered an island there (a component with state of its own), the browser kept it whatever the branch.
