---
'clarusjs': patch
---

`clarusjs serve` starts without vite: the CLI loads each command's modules when it runs, so a production install (vite left out as an optional peer) serves a built site (#1801).
