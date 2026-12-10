---
'clarusjs': patch
---

The `script-css-import` lint rule warns for a CSS module imported in a script (`import s from './card.module.css'`) too: its class names reach the script, but no page links its stylesheet, so they style nothing. The warning says to use a `<style scoped>` block, or `@import` a `.css` file in the template.
