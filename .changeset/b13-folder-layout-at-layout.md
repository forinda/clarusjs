---
'clarusjs': patch
---

`@layout` in a folder layout (`+layout.tscl`) is now a located error, in the build and in `clarusjs check`: a folder layout can't choose its own layouts yet, and the directive was silently ignored (#847).
