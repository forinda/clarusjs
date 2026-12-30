---
'@clarusjs/ui-primitives': patch
---

`updateToast()` keeps a duration the toast was given (`toast('Uploading', { duration: 10000 })`, then a new message keeps its 10 s, not 5 s); a toast's default duration still follows the update, so a loading toast that succeeds closes after 5 s (#2046).
