---
'clarusjs': patch
---

After a fragment navigation or client render, a field marked `autofocus` in the new content takes focus (after the `#hash` target, before the page's heading), as it would on a full page load. One in an element kept across the swap (`data-cl-persist`) isn't focused (#905).
