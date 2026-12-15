---
'@clarusjs/editor': minor
---

`<editor-files>` and `<editor-send>` take content of their own (#1154): an icon or any markup goes inside them. `<editor-files icon="">` drops the 📎 (`icon` is its text, 📎 by default), and `<editor-send iconOnly>` drops its text, the label (or stop label) naming it for screen readers.
