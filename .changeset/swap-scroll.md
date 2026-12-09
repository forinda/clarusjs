---
'clarusjs': patch
---

A page change (fragment navigation and client routes) scrolls the new page into place as it is swapped in: to the top, to its `#hash`, or, on Back and Forward, to where the visitor was. The browser's scroll used to wait until the new page's islands had loaded, so on the first navigation after scrolling down (the islands' modules not loaded yet) the new page showed at the old page's scroll position, often its footer, before jumping to the top. `navigate(…, { scroll: false })` still keeps the position, and `afterNavigate()`, `navigatesuccess` and `navigate()` still resolve once the islands are attached.
