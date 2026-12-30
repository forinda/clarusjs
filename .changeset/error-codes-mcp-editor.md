---
'@clarusjs/ai': patch
'@clarusjs/language-server': patch
---

Error codes in the tools (#2076): the MCP server's `check` gives a coded error's code and the page that explains it (`CL0004: clarusjs explain CL0004, or https://clarusjs.com/errors/CL0004`) under its line, and the language server gives a coded error or warning its code, linked to that page in the editor's problems panel. A lint finding keeps its rule's name as its code.
