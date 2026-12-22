---
'clarusjs': patch
---

In development, the server warns once per component when an island's props and state pass 32 KB in the page's HTML, naming the component and the size. Production builds drop the check.
