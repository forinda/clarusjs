---
'clarusjs': patch
---

The 404 and 500 pages a request ends in are now rendered without folder `+guard.ts` files. Before, a root guard that redirected signed-out visitors left them a plain-text "Not Found" or "Internal Server Error" instead of the site's error page. The error page still gets the `locals` that `handle()` and the guards that already ran set, and stays private (`private, no-store`). This changes behaviour for sites with a root guard: a guard can no longer keep its visitors from the error pages. Visiting `/404` or `/500` directly still runs the guards.
