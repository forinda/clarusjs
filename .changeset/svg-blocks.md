---
"clarusjs": patch
---

An `@if` branch or `@for` row an island renders inside an `<svg>` now creates SVG elements. They were parsed as HTML, so a shape added in the browser (a `<circle>`, a chart's `<rect>`) didn't draw. Content inside a `<foreignObject>`, `<desc>` or `<title>` stays HTML.
