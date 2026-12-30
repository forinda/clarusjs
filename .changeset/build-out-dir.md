---
'clarusjs': patch
'@clarusjs/deploy': patch
---

The build honours Vite's `build.outDir` (#2079): `client/` and `server/` go under it, not always under `dist/`, and `vite preview`, `clarusjs explain` and `clarusjs serve` (or `createListener()` and `createMiddleware()`, given that folder) read the site from there. The adapters write into it, and cPanel's `app.cjs` sits beside `client/` in it. Without `build.outDir` nothing changes.
