---
'@clarusjs/theme-docs': patch
---

`components` accepts an absolute file path (`fileURLToPath(new URL('./theme/footer.tscl', import.meta.url))`) as well as `/src/…` from the site's root (#2037). A name every object has (`toString`, `constructor`) isn't taken for a part: `components` and `clarusjs-docs-eject` say it isn't a part of the theme and list the parts, rather than failing with a TypeError or "no file at".
