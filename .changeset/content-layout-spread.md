---
"@clarusjs/content": patch
---

A Markdown page's spread to its layout is written in parentheses in the generated source, so `clarusjs check` (which now reports unknown keys in a component spread written as an object literal) still lets a layout declare only what it uses (#1172, #830).
