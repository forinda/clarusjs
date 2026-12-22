---
'clarusjs': patch
---

The compiler warns at a `<style scoped>` block in a component whose top-level element is `<html>` (a full-document layout): `<html>` and everything in it never get the component's scope class, so the block matched nothing, silently. It suggests `<style global>`. Scoping itself doesn't change (#1736).
