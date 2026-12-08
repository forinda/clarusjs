---
"clarusjs": patch
---

A built client route whose `load()` reads the manifest (`readManifest()`) gets its `__data.json` written again with the manifest, as its shell already was, now that the two share one `load()`.

`<select [value]>` matching an option by its text decodes numeric references as HTML does (`&#128;` is `€`; `&#0;` and a surrogate are U+FFFD), and an option whose text renders a `Symbol` no longer fails the render.

An `action()` call whose function cancels it at once (disposing its island) rejects from `runAsync()` (and `run()` gives `undefined`) instead of returning the function's answer, and an effect that throws when a call clears `error` no longer leaves a half-made call that later calls with the same input join.

A keyed `resource()` whose `initial` is a different `Map`, `Set` or `BigInt`-holding value than the cached answer now replaces it; before, two Maps compared equal.
