---
'clarusjs': patch
---

An unclosed `{`, a `}` with nothing to close, an unterminated string or an unclosed comment in a component `<style>` is an error at that place in the file. It used to compile: in a scoped block the `@scope` wrapper's `}` closed the rule, and the CSS after it was lost or misread.
