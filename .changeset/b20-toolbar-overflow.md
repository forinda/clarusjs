---
'@clarusjs/editor': minor
'@clarusjs/ui': patch
---

Toolbar overflow (#1150): `toolbar(el, { editor, overflow: { label } })`, or `<editor-toolbar overflow="More">`, hides the buttons past the toolbar's width, last first, into a More menu (`data-part="tool-more"` and `"tool-menu"`, `role="menu"` of `menuitemcheckbox`es) running the same commands with the same pressed and disabled state. Widths are measured with a ResizeObserver and kept while hidden; a separator goes with the button after it; roving focus skips hidden buttons. `@clarusjs/ui` styles the button and menu and keeps such a toolbar on one row.
