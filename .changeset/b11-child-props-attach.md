---
'clarusjs': patch
---

A child island attaches with the props its parent island renders in the browser, not the server's, when the parent's state differs at attach (a value seeded in an effect or from a store): it showed the server's value until the parent changed it again (#1134).
