---
"clarusjs": patch
---

A component outside the project's root, in a folder no named package.json covers, gets the same built URL in every checkout: its folder is hashed as seen from the root, not by its absolute path (#2016).
