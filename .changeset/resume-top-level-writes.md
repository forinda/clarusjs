---
'clarusjs': patch
---

An island's top-level writes now apply once (#883). The script runs on the server and again in the browser. Before, the browser started from the server's final state and applied `n++` or `items = [...items, 2]` a second time, and on the server a `derived()` declared before such a write kept the value from its own line. The browser now goes back to the server's final values once its script's top-level code has run, and the server computes top-level derived values again after the script. A write that depends on `browser` (`if (browser) can = …`) is the browser's own and is kept. Components whose top-level code writes no state compile as before.
