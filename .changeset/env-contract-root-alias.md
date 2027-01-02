---
"clarusjs": patch
---

An env contract loads with a tsconfig path for `"/*"` (root-relative imports): the alias took the absolute paths the loader imports too, writing the root twice, so `clarusjs check`, dev and the build failed with "couldn't load the env contract" (#2228).
