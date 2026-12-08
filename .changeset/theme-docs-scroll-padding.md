---
"@clarusjs/theme-docs": patch
---

In-page jumps (a `#hash` link, a heading's permalink, an "On this page" link, a search result to a section, a URL with a hash) stop 16px below the sticky header instead of hiding the heading under it: `html` gets `scroll-padding-top: calc(var(--header-height) + 16px)`. Lesson steps used their own `scroll-margin-top` for the same offset; it is removed, since the page-wide padding now covers them.
