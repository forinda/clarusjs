---
'clarusjs': minor
---

The build and `clarusjs check` warn about a page with state that renders the document (`<html>`), either itself or through a layout component it wraps its content in (#1642). Its island would wrap `<html>`, which browsers drop, so it never attached, with no error. The warning points to the page and says to move the state into a component inside `<body>`.
