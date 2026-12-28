---
'@clarusjs/language-server': patch
---

Lint runs once per version of a file: code actions, asked for on every cursor move, and diagnostics reuse the findings while the text is the same. On a large component each request ran the whole lint again.
