---
"clarusjs": patch
---

Fragment navigation and client routes' data requests always ask the page's own origin, whatever the link's path looks like (#1992).
