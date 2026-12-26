---
'@clarusjs/devtools': patch
---

The Routes tab lists routes by path, comparing numbers as numbers (`/page-4` before `/page-39`) and ignoring case. It used to list them in the order the server matches them, which reads as random in a long list.
