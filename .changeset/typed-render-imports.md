---
'clarusjs': minor
---

`clarusjs check` types the props of an `x.tscl?render` import by the component (#894): `render({ name: 42 })` for a `name: string` prop is an error in a test, as it is for `x.tscl`. A component with no required props can be rendered with none. Not on Windows, where a file name can't hold the `?` it needs, nor under `NodeNext` module resolution, which adds no extension to look it up: there `?render` stays untyped.

A test helper that takes the module as `{ render(props: object): … }` no longer accepts a typed one (a component's props aren't any object): type it by the module's own `render`, as the testing guide's `mount` now does with `Parameters<S['render']>`.
