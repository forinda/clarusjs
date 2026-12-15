---
'clarusjs': patch
---

`navigate('#section', { scroll: false })` keeps the scroll position: a `#hash` within the page no longer scrolls to its target, with or without the Navigation API and under `scroll-behavior: smooth` (#1228).
