---
'@clarusjs/devtools': patch
---

The endpoint runner keeps working when browser storage is blocked. An endpoint's own header replaces a shared one whatever the case of its name. Copy as curl sends the body as typed with `--data-raw` (a body starting with `@` is no longer read from a file) and uses `--head` for HEAD; both copies keep the body exactly as typed, so large numbers aren't rounded. The copy names the shared headers it includes.
