---
'@clarusjs/editor': patch
---

An editor without `onSend` no longer clears its document on Enter or Ctrl/⌘+Enter (#1164): it has no send, so Enter is a new line, Ctrl/⌘+Enter is left to an extension or a plugin, and `send()` returns `false`. The editor's `value` is now published before the view updates (#1233), so a plugin view's `update()` reads the value that goes with its document; effects the value wakes still run after the view is updated.
