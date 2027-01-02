---
"clarusjs": patch
---

The `img-alt`, `label-field` and `accessible-name` lint rules compare attribute names without case, as HTML does: `<img ALT="">`, `<label FOR="x">` and `<button ARIA-LABEL="Close">` are no longer reported, and `<a HREF="/">` is checked as a link (#2215).
