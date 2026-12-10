---
'clarusjs': patch
---

A component `<style>` block's attributes are checked. `<style lang="scss">` (any `lang` but `css` or `postcss`) is an error at the attribute: clarusjs compiles plain CSS, so write CSS (nesting covers most of what Sass does) or compile the file to `.css` and `@import` it. An attribute the block ignores (`module`, a misspelt `scope`) and `scoped` or `global` with a value (`<style scoped="false">` is still scoped) are warnings at the attribute, with a "did you mean" where one is close; these blocks compile as before. `parse()`'s result has a new optional `warnings` list for them.
