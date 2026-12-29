---
'clarusjs': patch
---

A `<cl-head>` inside an island's `@if`, `@for` or `@await` is a located warning in `clarusjs check` and the build (#1955): the server puts its tags in `<head>`, but when the browser renders the block again they land in the body. Move it out of the block.
