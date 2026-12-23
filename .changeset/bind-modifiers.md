---
"clarusjs": minor
---

`[(value.trim)]`, `[(value.number)]` and `[(value.lazy)]` on a text field or a `<textarea>`, as Vue's v-model modifiers: `.trim` writes the text without the spaces around it (a field being typed in keeps what was typed), `.number` writes a number from a text field, and `.lazy` writes on `change` instead of on each keystroke. They combine (`[(value.lazy.trim)]`). Compiled into the write-back; the runtime's keep rule for a field being typed in costs no bytes.
