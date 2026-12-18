---
'clarusjs': patch
---

A client route's body scripts run, on its first render and on every client navigation, as on a server-rendered page: an embed's `<script>` written by a component now works on client routes. Data scripts (`type="application/json"`) stay data, a script inside `<noscript>` never runs, and on a page with a script nonce only scripts with that nonce run.
