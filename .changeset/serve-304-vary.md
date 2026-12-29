---
"clarusjs": patch
---

`clarusjs serve` sends `Vary: Accept-Encoding` with a 304 for a file that has precompressed copies, as its 200 has (#2008).
