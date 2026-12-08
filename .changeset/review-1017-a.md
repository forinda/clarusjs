---
"clarusjs": patch
---

A built client route whose `load()` reads the manifest (`readManifest()`) gets its `__data.json` written again with the manifest, as its shell already was, now that the two share one `load()`.

`<select [value]>` matching an option by its text decodes numeric references as HTML does (`&#128;` is `€`; `&#0;` and a surrogate are U+FFFD), and an option whose text renders a `Symbol` no longer fails the render.
