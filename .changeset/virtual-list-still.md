---
'clarusjs': minor
'@clarusjs/ui-primitives': patch
---

`@transition` around a virtualised `@for` no longer breaks scrolling (#912). Inside an element with `data-cl-still`, `@transition`'s rows come and go at once and nothing slides. `virtualList()` and `virtualGrid()` set it on the viewport while they change the rows in view, so recycled rows don't run leave transitions that kept them in the flow and offset the list; rows the list itself adds or removes still animate. `data-cl-still` is new in the HTML contract.
