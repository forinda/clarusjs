---
'clarusjs': patch
---

Fragment navigation runs the new region's inline scripts, as a page load does: an embed's or widget's `<script>` now works after a swap, and runs again on every arrival (Back included). Data scripts (`type="application/json"`) stay data. Under a CSP with hashes or nonces, a script the first page's policy doesn't allow is refused after a swap. A script inside `<noscript>` never runs, and on a page with a script nonce only scripts with that nonce run.
