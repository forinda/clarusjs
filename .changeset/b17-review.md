---
'clarusjs': patch
'@clarusjs/content': patch
---

Batch 17 review fixes:
- The `aria-current` warning for fragment navigation finds the `data-cl-swap` region exactly as the swap does. It ignores commented-out links and attribute names in text, and stays quiet for client routes, whose navigation replaces the whole body (#849).
- The `headers` warning shows the full value a path gets, every matching rule joined (#869).
- A link to a page in a quiz question goes to that page's route, as links in the page's own text do (#1190).
