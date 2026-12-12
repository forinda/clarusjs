---
'@clarusjs/content': minor
---

A Markdown table renders inside `<div class="table-wrap" tabindex="0">`: the wrapper scrolls a wide table and takes focus (it was the table's `tabindex`), so the table itself can stay `display: table` (#1169).
