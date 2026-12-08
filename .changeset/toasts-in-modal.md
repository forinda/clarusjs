---
"@clarusjs/ui-primitives": patch
"@clarusjs/ui": patch
---

Toasts raised while a modal dialog is open show above it and can be used: a modal makes the rest of the page inert and covers it, so a toast's Undo couldn't be reached. While one is open, `<toast-region>` moves its list into the topmost modal as a popover and brings it back when the dialog closes. Escape on a toast in a dialog dismisses the toast, not the dialog. `ui.css` places the list when it's a popover.
