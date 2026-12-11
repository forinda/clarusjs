---
'clarusjs': patch
'@clarusjs/theme-docs': patch
'@clarusjs/ui-primitives': patch
---

Batch 16 review fixes:

- **clarusjs:**
  - A keyed row's logical assignment whose value runs code (`t.done ||= check()`) is written to the row.
  - A row tracked by `t['id']` keeps its compiled write when the handler has a local named `id`.
  - A keyed row written in an effect no longer makes that effect follow the list it changes.
  - A comma expression in `track` stays the key.
  - An offline Back or Forward whose page already swapped in keeps its URL when something after the swap fails, and a failed one no longer interrupts a navigation started after it.
  - Template `@import`s of modules in a package's components are pre-bundled in dev.
  - The development `@if` attach warning no longer reports untouched fields the browser fills in (a range, a select without `selected`), and a control named `querySelectorAll` no longer breaks it.
- **theme-docs:** the phone site menu closes when the window widens to 700px, instead of leaving the page inert.
- **ui-primitives:** in `dragDrop`, Escape in a control inside the held item cancels the drag, and a press in a field forgets an earlier press that was never released. An item marked `contenteditable="false"` drags again.
