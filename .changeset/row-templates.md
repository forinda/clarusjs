---
'clarusjs': minor
---

Row templates in islands (#1263): a `<slot name="option" [option]="item">` directly in an island's `@for` row passes the row to its fill, `@slot('option', { option }) { … }`, which renders each row. The server renders the fill in the rows it sends; for the rows the browser adds, the build compiles the fill into its own small module, which the island's `<cl-island>` names in a new `f` attribute and the loader loads before attach. A fill there reads what its slot passes and the components it renders; a name from the page's script is an error that says to pass it through the slot. Events in such a fill aren't supported yet.
