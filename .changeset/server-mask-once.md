---
'clarusjs': patch
---

Serving a page masks its comments and scripts once per version of the page instead of once per lookup: about half the time per page on the docs site's largest pages (#917). The HTML sent is unchanged.
