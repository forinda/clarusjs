---
'clarusjs': patch
---

A CSS error in a component's `<style>` that the build finds while minifying (such as a dangling combinator) is reported at the component's own file, line and column, `src/components/x.tscl:9:5 Invalid dangling combinator in selector`, instead of inside the gathered stylesheet in `.clarusjs/styles/`.
