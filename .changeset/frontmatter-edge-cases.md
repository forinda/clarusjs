---
'@clarusjs/content': patch
'clarusjs': patch
---

Frontmatter edge cases (#2051): a title, description or heading holding a carriage return or U+2028/U+2029 compiles; frontmatter YAML that doesn't parse is an error naming the page and the line in it (`src/pages/guide/intro.md:3:7 invalid frontmatter: …`); frontmatter that is a value or a list rather than `key: value` lines is an error rather than passed to the layout. `clarusjs check` reports a page source's error at the line and column it gives (`line` and `column` on the error), else at 1:1 as before.
