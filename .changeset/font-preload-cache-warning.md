---
'clarusjs': patch
---

`vite build` warns, once per file, when a `<link rel="preload" as="font">` points at a font in `public/` that no `headers` rule caches: it keeps its name, so browsers revalidate it on every page load. The warning names both fixes: import it from CSS under `src/` (hashed, cached for a year) or add an immutable `Cache-Control` rule and rename the file when it changes. A relative `href` is resolved from the page's URL under the base, as the browser does, and a preload from another origin is never taken for a file in `public/`.
