---
'@clarusjs/content': patch
---

With `markdown({ components })`, an autolink starting with capitals (`<Jane.Doe@example.com>`, `<HTTPS://example.com>`) is a link rather than an unknown component, and a component tag inside an HTML comment (`<!-- <OldWidget /> -->`) is neither imported nor checked (#2050).
