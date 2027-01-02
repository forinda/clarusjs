---
"clarusjs": patch
---

The server entry points' declarations type-check in a server project without the DOM lib (`lib: ["ES2023"]`, `skipLibCheck: false`): `Transition` moved to a DOM-free module, so `clarusjs/server` no longer reaches `Element`; `eventStream()`'s `headers` is `Headers | Record<string, string> | [string, string][]` instead of the DOM's `HeadersInit`; and `clarusjs/node` and `clarusjs/vite` reference Node's types themselves, so they need no `types: ["node"]` (#2251).
