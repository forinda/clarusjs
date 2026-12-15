---
'clarusjs': patch
---

A stateful child component that an island re-renders in the browser no longer runs its script's `effect()` and `onDispose()` on each re-render (#1484): its effects run once, when the child island attaches, and its cleanups when that island is released. In the browser, a component's render module now gets an `effect()` and `onDispose()` that do nothing, as it gets `browser` false (#833).
