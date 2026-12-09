---
"clarusjs": patch
---

Offline, a link handled by fragment navigation or a client route no longer sends the visitor to the browser's error page: they stay on the page (and its URL), the failure is still reported to `onNavigateError`, and the link works again once they are back online (#904).
