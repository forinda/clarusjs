---
"clarusjs": patch
---

A row template's fill follows its row: when an island's `@for` keeps a row but gives it new data (`items` replaced with objects of the same ids and new names), the fill renders again with it, as a plain `{{ item.name }}` in the row does. The row's slot range now sits in a hole of its own (#1961).
