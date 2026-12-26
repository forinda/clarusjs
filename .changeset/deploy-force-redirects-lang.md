---
'@clarusjs/deploy': patch
---

`netlify({ forceRedirects: true })` still finds the redirects' pages now that clarusjs writes them with `<html lang="en">`.
