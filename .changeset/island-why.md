---
'clarusjs': minor
---

Why a component is an island (#1654). The compiler's new `islandReason()` returns the first reason it found and where it is: a `<script>` that runs code, an event the component sends, `(click)`, `[(x)]`, `[use]`, `[engine]`, `@transition` or a model. The build manifest records it as `islands[].why`, `{ because, detail, at: 'file:line:col' }`. `clarusjs explain` prints it, for example "counter (0.3 KB, on page load): island because of (click) at src/components/counter.tscl:13:9", and so does the MCP `explain` tool. No runtime bytes.
