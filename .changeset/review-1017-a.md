---
"clarusjs": patch
---

A built client route whose `load()` reads the manifest (`readManifest()`) gets its `__data.json` written again with the manifest, as its shell already was, now that the two share one `load()`.

`<select [value]>` matching an option by its text decodes numeric references as HTML does (`&#128;` is `€`; `&#0;` and a surrogate are U+FFFD), and an option whose text renders a `Symbol` no longer fails the render.

An `action()` call whose function cancels it at once (disposing its island) rejects from `runAsync()` (and `run()` gives `undefined`) instead of returning the function's answer, and an effect that throws when a call clears `error` no longer leaves a half-made call that later calls with the same input join.

A keyed `resource()` whose `initial` is a different `Map`, `Set` or `BigInt`-holding value than the cached answer now replaces it; before, two Maps compared equal.

Calls to an `action()` running at the same time are joined only when their inputs are the same data: `NaN` and `null`, a `Date` and its string, or two Maps with different entries no longer share one request (each got the first call's answer), and equal BigInt inputs now join.

A keyed `resource()` whose `initial` is an object with its own `$cl` key is no longer taken for an equal `Map`, `Set` or other written-out value (and an `action()` input with one no longer joins a call with such an input).

`abort()` on an `action()` (and its island going away) cancels only the calls in flight when it's called: a call started from an abort listener runs and keeps `pending` true, where before cancelling never ended.
A bound `<select [value]>` or `[(value)]` reads its value once, where the select is: an option inside a `@for` whose item has the same name is compared with the select's value, not with itself. An option's `{{ }}` text (and a bound or interpolated `value`) is evaluated once, for its `selected` and for what it renders, and an option with an interpolated `value="{{ … }}"` is matched by that value instead of its text.
