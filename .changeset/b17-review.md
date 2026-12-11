---
'clarusjs': patch
'@clarusjs/content': patch
---

Batch 17 review fixes:
- The `aria-current` warning for fragment navigation finds the `data-cl-swap` region exactly as the swap does. It ignores commented-out links and attribute names in text, and stays quiet for client routes, whose navigation replaces the whole body (#849).
- The `headers` warning shows the full value a path gets, every matching rule joined (#869).
- A link to a page in a quiz question goes to that page's route, as links in the page's own text do (#1190).
- An `@if` swap no longer throws when the removed branch holds a `<form>` with a field named `querySelector`.
- An animated `@if` that swaps branches at attach releases the server branch's child island.
- The swap region and the page check skip tag-shaped text inside attribute values.
- A `steps` check that returns or throws an error for no field focuses the form's message.
