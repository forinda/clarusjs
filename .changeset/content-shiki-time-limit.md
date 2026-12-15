---
'@clarusjs/content': patch
---

Code blocks are always highlighted in full: on a slow or busy build machine, Shiki's per-line time limit could leave the rest of a line as one uncoloured span.
