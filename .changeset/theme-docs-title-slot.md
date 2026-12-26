---
'@clarusjs/theme-docs': minor
---

The docs and lesson layouts have a `title` slot. With `markdown({ titleSlot: 'title' })`, a page's `<h1>` comes before the phone's inline "On this page" box, for screen readers too, rather than after it (#916). Pass the slot on from your own layout: `@slot('title') {<slot name="title"></slot>}`.
