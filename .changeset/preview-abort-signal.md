---
"clarusjs": patch
---

Under `vite preview`, `request.signal` now aborts when a browser leaves before the answer starts. Preview's compression held the server's listener until the response began, so a visitor who left during a guard or `load()` was never noticed there (`curl` without `Accept-Encoding` was).
