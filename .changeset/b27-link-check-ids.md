---
'clarusjs': patch
---

The build's link check finds each page's ids once, however many links point into it (#917), instead of once per link: faster builds for sites whose pages link to each other's sections.
