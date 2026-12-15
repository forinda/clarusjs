---
"clarusjs": patch
---

Fragment navigation and client routes: a page whose render throws on the server (its fragment or `__data.json` answered with a 5xx) is reported to `onNavigateError()` again, with the status (`500`) as the error, before the page loads normally. Only answers under 500 (a missing page, a redirect, another deploy's page) load quietly (#904, #1512 review).
