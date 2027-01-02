---
"clarusjs": patch
---

The `one-root` error and lint rule (CL0049) no longer offer to wrap table rows, cells, list items, `<dt>`/`<dd>`, options or SVG and MathML parts in a `<div>`, where the browser would drop or move them: the message names the wrapper that fits (`<tbody>`, `<tr>`, `<ul>`, `<dl>`, `<select>`, `<g>`), and `clarusjs check --fix` and `clarusjs migrate` leave the file as it is (#2209).
