---
"@clarusjs/language-server": patch
"clarusjs": patch
---

Hovering a component's event shows `name: Type`, as an input's hover does, instead of an `@event` line, so components declared with `defEvents()` read in their own form. The `h()` JSDoc example declares its page's input with `defProps()`.
