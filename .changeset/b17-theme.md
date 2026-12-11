---
'@clarusjs/theme-docs': patch
'@clarusjs/content': patch
---

Docs theme fixes:

- A quiz question keeps its inline Markdown (code, emphasis, links). `@clarusjs/content` passes it as HTML in the quiz component's `question` slot, and the theme's quiz renders that slot, falling back to the plain `question` text (#1190).
- The learn path no longer labels a lesson "Finish lesson N first": every lesson stays open, so a lesson not started shows its minutes (#1189).
- The chrome's buttons and inputs use the page's font instead of the browser's control font. The theme toggle shows a moon, sun or monitor icon instead of a text glyph (#1207).
