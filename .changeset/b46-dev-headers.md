---
'clarusjs': minor
---

New: `vite dev` sends the `headers` rules (and the built-in `nosniff` and `Referrer-Policy`) on pages, server routes and `public/` files (never on Vite's own module, source or `/@fs/` responses), as `clarusjs serve` and `vite preview` do, so a page tested in dev gets the headers it ships with. Three are left out in dev: `Access-Control-*` (CORS stays Vite's `server.cors`), `Cache-Control` (dev's files keep their names while they change, so they revalidate) and `Content-Security-Policy` (dev's pages load Vite's client and styles a built site's policy would block). `headers: false` sends none. A dev behaviour change ahead of 1.0.
