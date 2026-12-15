---
'@clarusjs/content': minor
---

A Markdown heading ending in `{#id}` uses that id (`## Install it {#setup}` is `#setup`), and the `{#id}` is left out of the heading's text, "On this page" and search. The id is used as written and holds letters, digits, `_`, `.`, `:` and `-` (anything else and the braces stay text); only a trailing `{#id}` outside code counts, and a repeated id is numbered like a generated one (#1497).
