---
'clarusjs': patch
---

A top-level `@import` after a rule (or a comment) in a `<style scoped>` block is an error at the `@import`: only the statements at the top of the block are moved out of its `@scope`, and inside `@scope` browsers ignore an `@import`. Move it to the top of the block.
