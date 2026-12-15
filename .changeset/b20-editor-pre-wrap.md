---
'@clarusjs/editor': patch
---

The field keeps `white-space: pre-wrap` itself (#1415). ProseMirror needs it; on a page without `@clarusjs/ui`'s stylesheet, or one that sets the field's white-space to normal, Chromium typed a no-break space after a mark ended (`a **b** c`), and the value stored `&nbsp;` where an ordinary space was typed.
