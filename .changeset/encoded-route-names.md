---
"clarusjs": patch
---

A page whose file name has non-ASCII characters or a space (`café.tscl`, `a b.tscl`) answers at its encoded address (`/caf%C3%A9`, `/a%20b`) in dev, on a server and through the client router, not only on static hosts (#1938).
