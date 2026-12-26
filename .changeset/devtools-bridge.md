---
'@clarusjs/devtools': minor
---

The panel now reaches the page only through the bridge (`window.__clarusjsDevtools`). Everything that crosses it is plain data, and the page's answers are promises: the page reads its own component tree and head, names each component by an id, and sends events through `on()`. The panel no longer reads `parent.document`, `parent.location` or listeners on `parent`. This is groundwork for a browser extension panel, which would talk to the page through messages. Nothing changes in how the panel works.
