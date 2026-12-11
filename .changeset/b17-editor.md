---
'@clarusjs/editor': minor
---

Editor fixes:

- An extension's `Enter`, `Shift-Enter` and `Mod-Enter` bindings run before the built-in Enter handling, so a list's Enter can split its item, in a composer too. A binding that returns `false` leaves the key to the default (send, or a new line). No key binding runs while an input method is composing (#1142).
- `suggestion()` takes any trigger string (`'{{'`, `'#'`, `'$'`), matched literally, and its range covers the whole trigger, so picking from `{{` leaves no `{` behind (#1144, #1230).
- `unlink()` at the caret removes only the link the caret is in, not an adjacent link with another `href`. New `linkRange(state, pos)` returns that range and `href`, for a toolbar or link popover (#1232).
