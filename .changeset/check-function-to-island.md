---
'clarusjs': patch
---

`clarusjs check` reports a function passed to an island's input (`<picker [onPick]="(v) => …" />`) at the input, saying an island's inputs are sent to the browser as data and to send an event with `defEvents()` instead. Before, check passed it and the render failed with "cannot send onPick to the browser" and no location.
