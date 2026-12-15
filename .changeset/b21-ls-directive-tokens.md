---
'@clarusjs/language-server': patch
---

`@transition`, `@event`, `@context`, `@layout` and `@extends` get semantic tokens (keywords), so editors without the TextMate grammar colour them. The HTML view now blanks those directive lines and a `@transition` head and its closing brace, as it does for the other directives and blocks.
