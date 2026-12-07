---
'clarusjs': patch
---

Built files from a package outside the app's root (a `workspace:` or `link:` dependency) are named after the package (`assets/_/acme-theme/src/…`), or by a short hash of their folder when no `package.json` names them, instead of by the folders between the root and the package. Built URLs and `<cl-island src>` no longer show those folders.
