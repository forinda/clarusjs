---
'clarusjs': patch
---

The dev server picks up a component file added or removed while it runs: the pages and components already using its tag, or `@import`ing it, are compiled again and the browser reloads. Before, a page kept rendering the tag as an unknown element (or the failed import's error) until the server restarted (#1133).
