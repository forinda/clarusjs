---
'clarusjs': minor
'@clarusjs/ui-primitives': patch
---

`@transition` around a virtualised `@for` no longer breaks scrolling (#912). Inside an element with `data-cl-still`, `@transition`'s rows come and go at once and nothing slides. `virtualList()` and `virtualGrid()` set it on the viewport while they change the rows in view, so recycled rows don't run leave transitions that kept them in the flow and offset the list; rows the list itself adds or removes still animate. `data-cl-still` is new in the HTML contract. They take it off a microtask after the range update (so effects a batch runs then see it too), and never take off a `data-cl-still` the app set itself; a row still entering when it's recycled has its enter cancelled. An `onEnterCancelled` that throws is reported, and the row (or leave) it was cancelling still goes on.
