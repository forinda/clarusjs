---
'clarusjs': minor
---

A `<link rel="preload">` whose `href` is relative (`./fonts/brand.woff2`, `../hero.avif`) now preloads the built file when that file is beside the component (#1023): the page preloads the same hashed file in `/assets/` that a stylesheet's `url()` loads, cached for a year. With no such file, the `href` stays as written (relative to the page, as before), and one starting with `/` is still a file in `public/`. A `href` bound from data is still refused. The build's warning about preloading a font from `public/` names this fix.
