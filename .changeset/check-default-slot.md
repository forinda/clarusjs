---
"clarusjs": patch
---

`clarusjs check` reports content in the tag of a component with no default slot (`<badge>new</badge>`), which fails the render, at the content, with the component's slots (#1964).
