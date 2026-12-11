---
'clarusjs': minor
'@clarusjs/ai': patch
---

New `tick()` in `clarusjs/runtime` (#1324): resolves once the writes made so far are on the page. Since 0.26 an event's writes reach the page after its handlers return, so a handler that shows or un-hides an element and then calls `focus()`, `scrollIntoView()` or `showModal()` on it did nothing (the element was still `inert`, `hidden` or not inserted). Write `open = false; await tick(); trigger.focus()`. The events guide, the runtime reference and the agent guidance's common mistakes say so.
