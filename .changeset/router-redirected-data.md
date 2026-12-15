---
'clarusjs': patch
---

The client router loads a page normally when its `__data.json` request is redirected (a guard or a host rule sending the visitor elsewhere), so the browser follows the redirect, instead of rendering the route with the redirect target's data (#1496).
