---
'clarusjs': minor
---

Hardening around what reaches the browser and what keeps running:

- **A file in `public/` under a folder with a `+guard.ts` now fails the build and the dev server.** Public files are served before any route, so the guard never ran for them. Move such files out of `public/` and serve them from an endpoint under the guard.
- Island props and state, and client-route data, warn (once, on the server) when a key looks private (`password`, `passwordHash`, `apiKey`, `accessToken`, `secret`, …) or the data is over 32 KB, since all of it is readable in the page.
- Guards (`+guard.ts`), loaders (`*.load.ts`) and `src/server.ts` are server-only, like `src/server/`: browser code can't import them, and the dev server no longer serves their source.
- On `clarusjs serve`, the dev server and `vite preview`, `request.signal` aborts when the visitor goes away before the answer is sent, so an endpoint can stop slow work it started.
