---
'clarusjs': patch
---

A `<style scoped>` rule that starts outside the component (`html.dark .card`, `body > .card`, `:root { … }`, `:global(.dark) .card`) now gives a located warning (#826). Such a rule matches nothing in the component's `@scope`, and the browser drops `:global()`. The warning names a form that works, `.card:is(html.dark *)`, or points to `:scope` and `<style global>`. The CSS stays as it is.
