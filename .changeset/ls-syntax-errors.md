---
'@clarusjs/language-server': patch
---

A template syntax error (an unclosed `@if`) is reported unless the editor says TypeScript 7 runs clarusjs's content mapper (`initializationOptions.tsMapper`, which the VS Code extension sets). Before, a tsconfig that named the mapper was enough to hide it, so in any other editor, with VS Code's own TypeScript or in an untrusted folder it showed nowhere.
