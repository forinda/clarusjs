---
"clarusjs": patch
---

`@for` rows and `@if`/`@await` branches that an island renders in the browser read the context at their place, including what islands holding them provide. A list of `<uiMenuItem>`s or `<uiTab>`s inside a `<uiMenu>` or `<uiTabs>` no longer throws "reads context …, which no component around it provides" when the list changes or a branch appears.
