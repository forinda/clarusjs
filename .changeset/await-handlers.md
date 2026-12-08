---
"clarusjs": patch
---

A handler may `await`: `(click)="saved = await save(note)"` now runs as an `async` function, on elements and on a component's events, and `clarusjs check` types it so. It compiled to a non-async function before, a syntax error that broke the whole island in the browser.
