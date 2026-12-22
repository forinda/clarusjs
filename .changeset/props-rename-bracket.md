---
'clarusjs': patch
---

The error for a renamed prop in `const { 'data-x': x } = defProps<T>()` now suggests `props['data-x']`, which is valid JavaScript, instead of `props.data-x` (#830).
