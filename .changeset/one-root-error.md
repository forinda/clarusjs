---
"clarusjs": minor
"@clarusjs/language-server": patch
---

**Breaking:** a component with several root elements is a compile error, no longer a warning (#810, warned about since 0.25): several elements at the top, a root `<fragment>`, an `@for` or `@await` at the top, a lone `<slot />` or text. Pages, layouts and whole `<html>` documents are exempt, as before. `clarusjs migrate --write` (or `clarusjs check --fix`) wraps them in a `<div>`; pick the element that fits.

The `one-root` lint rule is an error by default to match, and `clarusjs check` and the language server report the compile error once, as that rule's, with its quick fix.
