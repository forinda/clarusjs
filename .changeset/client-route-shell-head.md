---
'clarusjs': patch
---

A client route's shell carries its page's own head: its title (with the title template), description, social card
(og:title, og:description, canonical…) and `<html>` attributes such as `lang`, from the page rendered on the server
with its `load()`, so a shared link unfurls with the right card instead of a blank one. A page without a title no
longer gets an empty `og:title`.
