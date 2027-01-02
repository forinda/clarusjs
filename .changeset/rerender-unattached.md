---
"clarusjs": minor
---

`rerender()` from `clarusjs/testing` puts the new markup in when nothing is attached (`render(c, { attach: false })`: before, it did nothing), and `island` is then the new one. It takes new slots too: `rerender(props, slots)` (#2205).
