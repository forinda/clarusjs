---
'clarusjs': patch
---

On Node (the dev server, `vite preview` and `clarusjs serve`), a handler's answer no longer replaces the `Vary`, `Link` and `Set-Cookie` headers an earlier middleware set: `Vary` gets the union of both (case-insensitive), `Link` and `Set-Cookie` are appended to. Other headers are still the answer's.
