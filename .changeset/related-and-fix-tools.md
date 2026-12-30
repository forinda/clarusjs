---
'@clarusjs/ai': patch
'@clarusjs/language-server': patch
---

An error's other places and fix reach agents and editors (#2076): the MCP `check` tool prints a note naming the other place and says when `check --fix` applies a fix, and the language server shows the other place as related information and offers a template error's fix (a repeated import) as a quick fix.
