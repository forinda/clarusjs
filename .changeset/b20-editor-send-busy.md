---
'@clarusjs/editor': minor
---

`<editor-send>` is disabled while the field can't send: blank as well as past its limit, through the editor's new `sendable` signal, which runs the same check as `send()` (and `canSend`). `[busy]` (a reply streaming) turns it into Stop: the same button, `type="button"`, `data-state="busy"`, emitting `(stop)`, as does Esc in the field when nothing in it took the key (#1155).
