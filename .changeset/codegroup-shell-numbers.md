---
'@clarusjs/content': patch
---

With `lineNumbers` on, a shell block in a code group whose tab label isn't a file name (`[pnpm]`, `[npm]`) stays unnumbered like any shell command; `[deploy.sh]` and blocks that start with `#!` are still numbered.
