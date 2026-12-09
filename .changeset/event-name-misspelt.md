---
"clarusjs": patch
---

The `event-name` lint rule also reports a misspelled DOM event on an HTML element, `(clik)`, `(onclick)` or `(keyDown)`, which never fires, with the name it likely meant ("did you mean (click)?"). A name far from every DOM event is taken for a custom one, and custom elements and components are skipped.
