---
'@clarusjs/devtools': patch
---

Copy as fetch writes a JSON body as the object it is, `body: JSON.stringify({ … })`, instead of an escaped string (#1723). A body whose numbers wouldn't read back as written (beyond JavaScript's safe integers) stays a string, so nothing is rounded.
