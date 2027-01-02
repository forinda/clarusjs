---
"clarusjs": patch
---

The `html-nesting` lint rule (CL0094) covers more of what the HTML parser rewrites: text and `{{ }}` holes straight in a `<table>`, row group or `<tr>` (moved out of the table, leaving an island's markers empty), a `<select>`, `<input>` or `<textarea>` inside a `<select>`, an `<option>` in an `<option>` and a `<nobr>` in a `<nobr>` (#2208). It reports one cause once: after the parser closes a `<p>` (or an `<a>`, `<button>`, list item, heading or `<select>`), what follows is no longer checked against it, so `<p><div><div><div>` gets one warning, not three (#2218).
