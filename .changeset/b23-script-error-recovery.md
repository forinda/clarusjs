---
'clarusjs': patch
---

In the editor, an error in a `<script>` that parses (a prop name that isn't a JavaScript name, `defProps<{ 'data-x': string }>()`, or a renamed prop, `const { label: l } = defProps<…>()`) is one diagnostic at its name: recovery now blanks the prop or the statement it is about instead of the rest of its line, which left the statement open and added "script: Unexpected token" and "unclosed <script>" errors after it. The same error repeated past the end of the file is reported once (#1456).
