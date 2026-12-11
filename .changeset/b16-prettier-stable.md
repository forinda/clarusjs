---
'@clarusjs/prettier-plugin': patch
---

Two fixes for #1225:

- A tag inside a string in `{{ }}` (`{{ "a <b> tag" }}`) no longer fails the whole file with "Unexpected closing block". The hole is kept as written, as the compiler reads it.
- Formatting is idempotent: one `prettier --write` gives what `--check` accepts. Prettier's Angular formatter can lay out again, on a second run, text with a long `{{ }}` in it or a tag glued to what follows. The plugin now formats until nothing changes, with a third run at most.
