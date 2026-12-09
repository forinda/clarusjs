---
'clarusjs': patch
---

A click on an icon (an `<svg>` or a `<path>` in it) inside a lazy island's button, made before the island attaches, is no longer lost. A click or submit held back until an island attaches now happens once, after attach, on its real target: the replay is a copy of the event (pointer position, modifier keys) dispatched on the element clicked, so a `(click.self)` handler on an icon's button doesn't run, while a link still navigates and a submit button submits. Listeners outside the island no longer get the click twice (the original, then the replay): the original stops at the island, and they get the replay. Only capture-phase listeners above the island still see both.
