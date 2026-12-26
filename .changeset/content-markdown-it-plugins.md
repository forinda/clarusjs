---
'@clarusjs/content': minor
---

`markdown({ use })` takes markdown-it plugins of your own, each a plugin or `[plugin, ...options]`, run after the built-in ones, so a site adds syntax this package doesn't ship. For math, `use: [[texmath, { engine: temml }]]` (markdown-it-texmath and Temml, installed in the site) turns `$…$` and `$$…$$` into MathML at build time, which browsers display with no script, stylesheet or fonts. What a plugin renders is static HTML, escaped like the rest of the page.
