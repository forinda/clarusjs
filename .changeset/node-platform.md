---
'clarusjs': minor
---

On Node, `load()`, guards and endpoints get the host's request and response as `platform`: `{ req, res }` (`NodePlatform`, exported from `clarusjs/node`), with whatever the host's middleware put on them (Express's `req.user`). It is passed by `createMiddleware()`, `createListener()`, `clarusjs serve`, `vite dev` and `vite preview`; type it with `declare module 'clarusjs/server' { interface Platform extends Partial<NodePlatform> {} }`.

The status page a guard's `error(403)` shows gets the same platform.
