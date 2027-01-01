---
'clarusjs': patch
---

`<icon>` supports Iconify aliases that flip or rotate their icon (`hFlip`, `vFlip`, `rotate`), drawn as Iconify's own renderers draw them (#2137). They threw "doesn't support yet" before. Flips and turns add up along a chain of aliases, and a body's `<defs>` stay outside the transform.
