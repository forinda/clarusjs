---
"clarusjs": patch
---

An effect that throws on an external store's change is reported (`reportError`), not thrown into the store's own listener loop: `from()`'s other listeners (other islands) still run, and the store's `setState()` caller doesn't get an island's error (#1898).
