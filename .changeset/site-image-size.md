---
'clarusjs': minor
---

`site.image` can be an object, `{ url, width, height, alt }`, for what a social card says about its picture: `og:image:width` and `og:image:height` (Facebook shows the image on a link's first share with them) and `og:image:alt` with `twitter:image:alt`. When the image is a file in `public/` and the size is left out, the build reads it from the file's header (PNG, JPEG, WebP or GIF; no dependency). They go only with the site's image: a page with its own `og:image` sets its own. A bad `url`, `width` or `height` is a config error (#852).
