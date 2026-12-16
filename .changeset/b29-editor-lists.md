---
'@clarusjs/editor': minor
---

`@clarusjs/editor/pm` re-exports `prosemirror-schema-list` (`splitListItem`, `sinkListItem`, `liftListItem`, `wrapInList`…), the copy the built-in lists use, so an extension needs no `prosemirror-*` dependency of its own (#1514).
