---
"clarusjs": patch
---

An event binding hears events that don't bubble whatever their name: a `CustomEvent` dispatched without `bubbles: true` (such as `@clarusjs/ui-primitives`' `cl:dismiss`), `beforetoggle`, `scrollend` and media events like `playing` or `seeked` never reached their handler. Each island now listens for an event type twice, once on the way down for events that don't bubble and once as the rest bubble, instead of keeping a list of the types that don't (#832).
