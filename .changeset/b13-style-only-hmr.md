---
'clarusjs': patch
---

Dev: an edit to a `<style>` inside markup (a page's or layout's `<head>`) now reloads the page. Only a component's own top-level `<style>` blocks count toward a style-only update (#824).
