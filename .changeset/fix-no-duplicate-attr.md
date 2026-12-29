---
"clarusjs": patch
---

`clarusjs check --fix` no longer renames `className`, `htmlFor` or `xlink:href` to an attribute the element already has (`<p class="a" className="b">` became `<p class="a" class="b">`): the warning then says to remove it, and there is no fix (#2025).
