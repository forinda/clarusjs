---
"clarusjs": patch
---

Client routes keep repeated Open Graph properties (`article:tag`, `og:locale:alternate` and the others a page may repeat) as the server's head merge does, instead of collapsing them to the last one (#1944).
