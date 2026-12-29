---
"clarusjs": patch
---

An `@if` branch or `@for` row the browser renders inside `<math>` is MathML, as one inside `<svg>` is SVG; inside a text point (`<mi>`, `<mo>`, `<mn>`, `<ms>`, `<mtext>`) or `<annotation-xml>`, its content stays HTML (#1911).
