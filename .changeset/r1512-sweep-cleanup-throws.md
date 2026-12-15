---
"clarusjs": patch
---

An island whose cleanup throws as it leaves the page no longer keeps the other departing islands from being released: the sweep goes on and the error is reported (#844, #1512 review).
