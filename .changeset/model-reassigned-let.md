---
'clarusjs': patch
---

A component whose script reassigns a `defModel()` value inside a function now builds: the server output declares its inputs with `let` when one is a model (#901). It used `const`, so bundling the function failed (`ILLEGAL_REASSIGNMENT`), and calling it on the server would have thrown.
