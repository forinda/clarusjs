---
'clarusjs': patch
---

Client routes keep their layout's stylesheets: the shell links the CSS a layout (or page) imports in its script, built into its chunk and linked on no page before, and keeps the `<link rel="stylesheet">` and `<style>` written in the layout's `<head>` (#905).
