---
'@clarusjs/content': minor
'@clarusjs/theme-docs': patch
---

A code sample marked `:embed` (```` ```tscl :embed ````) is the playground itself, in the sample's place: an `<iframe class="playground-embed">` at the playground option's `href` + `/embed`, with the code in its hash, titled "Playground" (or "Playground: " and the block's `[title]`). The docs theme sizes and frames it.
