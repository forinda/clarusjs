---
'@clarusjs/language-server': patch
---

Scanning a `.tscl` file stays linear with unclosed `{{` in attribute values and unclosed `@if (` conditions: each was scanned to the end of the file, so a file with thousands of them took seconds per keystroke (and at startup). A hole now ends with its attribute value, and a condition with its line once it runs past 1,024 characters.
