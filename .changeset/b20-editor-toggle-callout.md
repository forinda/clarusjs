---
'@clarusjs/editor': minor
'@clarusjs/ui': patch
---

Toggle and callout blocks (#1186), each opt-in. `toggle`: `<div data-toggle="open|closed">`, its open state an attribute; `toggle` wraps the selected blocks, `fold` (Mod-Alt-Enter) opens or closes one, and in the browser a chevron button (`data-part="toggle-button"`, `aria-expanded`) does too. `callout({ emoji, pick })`: `<aside data-callout>`, made by `! ` or the `callout` command; its emoji is a labelled button calling `pick(current, set, button)`. `@clarusjs/ui`'s editor part folds a closed toggle (with or without JavaScript) and styles both buttons.
