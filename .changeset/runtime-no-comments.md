---
'clarusjs': patch
---

The published browser runtime (`dist/runtime/`) ships without comments, like the rest of the package, taking the
tarball from about 296 to 268 KB. `/* @vite-ignore */` stays on its dynamic imports; behaviour is unchanged.
