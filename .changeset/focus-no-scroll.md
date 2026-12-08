---
'clarusjs': patch
---

Back and Forward after a fragment or client-route navigation land where the visitor was (#905). Moving focus to the new page's heading scrolled the page, which stopped the browser restoring the scroll position, so Back from a scrolled page landed near the top. Focus now moves without scrolling.
