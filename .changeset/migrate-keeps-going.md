---
"clarusjs": patch
---

`clarusjs migrate` notes a file it can't parse and still migrates the others, instead of stopping with a stack trace after some files were already written; a path that doesn't exist is a note too (#2023).
