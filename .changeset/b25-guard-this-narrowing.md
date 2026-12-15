---
'clarusjs': patch
---

`clarusjs check`: a `this is T` method guard called with a variable (`shape.isCircle(force)`) narrows its object on both sides, and a tested method that declares `this` with several overloads (`ops.f(value)`) is checked against all of them. Check keeps a tested method call as written and adds calls beside it that narrow its argument when it is an argument guard (#1567).
