---
"clarusjs": minor
---

`parse()` and its syntax tree (`ParsedFile`, `TemplateNode`, `Attr` and the declarations) in `clarusjs/compiler` are stable, additively: in a 1.x minor a node may gain a new `type` and any node an optional field, and an existing type or field never changes or goes. A tool that walks the nodes keeps or skips a `type` it doesn't know. The component and icon helpers stay experimental (#1043).
