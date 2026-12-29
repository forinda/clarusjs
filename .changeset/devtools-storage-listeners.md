---
"@clarusjs/devtools": patch
---

The devtools panel works with storage blocked (the endpoint runner prepares its form, and a request that succeeded isn't shown as failed), and the listeners it adds on the page are removed when the panel goes (#2060).
