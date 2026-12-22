---
'@clarusjs/deploy': patch
---

`netlify()` under Vite's `base`: the function's paths are under the base (and the handler gets them without it), and a rewrite at the end of `_redirects` serves the base's paths from `dist/client`, which Netlify publishes at the site's root (#1734).
