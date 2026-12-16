---
'clarusjs': patch
---

`defineHandler()` counts a body as it arrives instead of collecting and joining it, which about halves the memory a large upload takes (a 40 MB form: about 230 MB to 120 MB at peak) (#1614). Reading a file part straight to storage, without the platform's own buffering, is #1610.
