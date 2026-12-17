---
'clarusjs': minor
---

`clarusjs check` on a folder with no `.tscl` files or pages exits with 1 and says so on stderr (#873), so a wrong path in CI fails instead of reporting "No errors.". **Behaviour change** for a CI step that ran it on such a folder.
