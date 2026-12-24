---
'clarusjs': patch
---

`vite` is an optional peer dependency, so a production install (`npm install --omit=dev`, cPanel's "Run NPM Install") no longer brings vite, rolldown and lightningcss: `clarusjs` installs in about 3 MB. Building still needs vite, which Getting started adds as a dev dependency (#1801).
