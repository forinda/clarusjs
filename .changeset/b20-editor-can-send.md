---
'@clarusjs/editor': minor
---

`canSend` option (#1231): decides whether Enter, Ctrl/⌘+Enter and `send()` send. It gets `{ doc, blank, over, editor }`; the default stays "not blank and within the limit". A composer with attachments sends them with no text: `canSend: ({ blank, over }) => !over && (!blank || files.length > 0)`.
