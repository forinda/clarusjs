---
'clarusjs': patch
---

The published browser runtime no longer carries TypeScript's import-rewrite helper, which did nothing there (its dynamic imports are absolute URLs): about 230 B gzip less in the island loader and as much in the fragment navigator, on every site that installs clarusjs (#919).
