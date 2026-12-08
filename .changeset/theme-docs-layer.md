---
'@clarusjs/theme-docs': patch
---

The theme's CSS is in a cascade layer, `components.theme-docs`, ordered after Tailwind's `base` and before its `utilities`, so a Tailwind v4 site's utilities (and any CSS of its own outside a layer) win over the theme, and Tailwind's reset doesn't (#915).
