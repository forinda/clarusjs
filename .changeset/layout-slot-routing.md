---
"clarusjs": patch
---

A page's top-level `@slot('x')` fill now reaches the innermost of its layouts that has a slot `x`, so a page can fill its root shell's `sidebar` and its folder layout's `crumbs` (#850). Before, every fill went to the innermost layout, and a fill for an outer layout's slot failed the render. A fill no layout has is a compile error at the fill, listing each layout's slots. `clarusjs check` routes fills the same way.
