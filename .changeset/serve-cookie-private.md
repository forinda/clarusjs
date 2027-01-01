---
'clarusjs': patch
---

`clarusjs serve`, `createListener()` and `createMiddleware()` treat a cookie set on the Node response before them, by a session middleware in front for example, as the answer's own. Such an answer is never public: its `Cache-Control` becomes `private`, or `private, no-store` if it had none, and a CDN's own cache header is removed, as for an answer that sets a cookie itself.
