---
'@clarusjs/editor': minor
'@clarusjs/ui': patch
---

`ghostText({ suggest, delay })` (#1146): after a pause, `suggest(before, signal)`'s continuation (a promise or an async iterable of chunks) shows at the caret as `data-part="ghost"`, never in the value, with an `aria-describedby` hint. Tab (`acceptGhost`) inserts it, Escape (`dismissGhost`), typing, moving or composing dismisses it and aborts the request; a plugin added with `addPlugin` (an open suggestion list) sees Tab first. `@clarusjs/ui` shows it muted.
