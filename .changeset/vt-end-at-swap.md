---
'clarusjs': patch
---

With `viewTransitions()`, a page change animates as soon as the new page is in, without waiting for its islands' code to load (#903). A slow island chunk froze the old page (up to 4 seconds, after which the browser aborted the transition), and clicks in that time were lost.
