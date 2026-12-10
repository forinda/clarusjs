---
'clarusjs': patch
---

A component without state inside an island is patched in place when the island updates it, instead of being removed and inserted again (#844, #845): focus, text typed into its fields and an open `<details>` in it survive, so tabs, toggle groups and fields made of small components no longer lose focus on every key. Its text and attributes follow the new render (an `open` the user toggled stays), a nested island in it takes its new props in place, and an update that renders the same HTML changes nothing.
