---
'clarusjs': patch
---

An island inside an element the app makes `inert` (a closed drawer or sheet) attaches as any other, so it works once the element stops being inert: it was taken for a branch leaving through `@transition` and never attached (#1224). A leaving branch is now told apart by what `@transition` marks on it, not by `[inert]`, so a `@for` row the app makes inert also slides into place with the others, and in dev an island under an app-set `inert` is swapped on edit.
