---
'@clarusjs/editor': minor
---

`chip(options)` (#1185): an inline token with attributes, configured per use (`{{variable}}`, `#tag`), as `mention` is for `@`. It brings its node, an insert command (`editor.run(name, attrs, range?)`, a suggestion's pick), Backspace removing it whole, and with `match` an input rule; its parse rule comes from `render`. `validate()`, `renderHTML()` and `toMarkdown()` handle it, and `plainText(value, format, extensions)` now takes the extensions so a JSON value's chips give their text.
