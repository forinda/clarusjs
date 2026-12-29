---
"clarusjs": patch
---

An island (a component with browser work) whose top-level element is a table part (`<tr>`, `<td>`, `<th>`, `<tbody>`, `<thead>`, `<tfoot>`, `<caption>`, `<col>`, `<colgroup>`) is a compile error at that element. The browser's parser moves its `<cl-island>` wrapper out of the table, so it failed to attach with `Cannot read properties of undefined` (#1963).
