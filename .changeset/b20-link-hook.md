---
'@clarusjs/editor': minor
---

`toolbar(el, { editor, onLink })` (#1149): the link button, and Mod-k, call `onLink(request)` for your own address field instead of the browser's prompt. The request gives the link at the caret (its `href`, and `from`/`to` for the whole link) or the selection, and keeps that range while your field has focus: `apply(href)`, `remove()` and `cancel()` select it again, act, and focus the editor. `LinkRequest` is exported.
`Editor.select(from, to?)` selects text, kept inside the document, and focuses: what an app's own popover calls to put the selection back.
