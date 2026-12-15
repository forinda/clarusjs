---
'@clarusjs/language-server': patch
---

`@transition`, `@event`, `@context`, `@layout` and `@extends` get semantic tokens (keywords), so editors without the TextMate grammar colour them. The HTML view now blanks those directive lines and a `@transition` head and its closing brace, as it does for the other directives and blocks. `@transition { … }` without arguments (or `@transition{`) keeps its body in the HTML view. A directive-like line inside an element or block stays text, as the compiler reads it, and a comment in a directive (`@event change: string /* don't */`) no longer hides the rest of the file from HTML features.
