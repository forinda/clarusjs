---
'clarusjs': patch
---

Before an island attaches, only the clicks it handles are held until its code loads: on an element with an event handler or a `[use]`, or inside a form. A plain link in the island now goes at once instead of waiting for the chunk (or, with `attach="idle"`, for the page to be idle) (#834).
