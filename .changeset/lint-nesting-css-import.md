---
'clarusjs': patch
---

Two new lint rules, warnings in `clarusjs check`, the dev overlay, the ESLint plugin and the editor (#1127):

- `html-nesting`: elements nested in a way the browser's HTML parser rewrites, so the page it builds isn't the server's HTML. A block element (`<div>`, `<ul>`, `<table>`, a heading, another `<p>`…) inside `<p>` closes it; `<a>` in `<a>` and `<button>` in `<button>` close the outer one; a `<form>` in a `<form>` is ignored; a heading straight in a heading or an `<li>` in an `<li>` closes the outer one; a `<tr>` or `<td>` outside a table is dropped; other elements straight in `<table>`, `<tbody>` or `<tr>` are moved before the table; and a `<tr>` straight in `<table>` gets a `<tbody>` the browser adds. The message names both elements, their lines and what the browser does.
- `script-css-import`: `import './x.css'` (or `.scss`, `.less`…) in a component's `<script>` is never linked into a page. Import a `.css` file in the template instead: `@import './x.css'`; a template `@import` takes only CSS, so compile a `.scss` or `.less` file to `.css` first and import that.
