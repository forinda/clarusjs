---
'clarusjs': minor
---

`clarusjs check` types the props of an `x.tscl?render` import by the component (#894): `render({ name: 42 })` for a `name: string` prop is an error in a test, as it is for `x.tscl`. Not on Windows, where a file name can't hold the `?` it needs; there `?render` stays untyped.
