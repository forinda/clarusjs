---
'clarusjs': patch
---

`clarusjs serve`, `createListener()` and `createMiddleware()` treat a cookie set on the Node response as the answer's own: one a session middleware in front sets before them, or as the headers are written (as express-session does). Such an answer is never public: its `Cache-Control` becomes `private`, or `private, no-store` if it had none, and a CDN's own cache header is removed, the answer's or one already on the response, as for an answer that sets a cookie itself.
