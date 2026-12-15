---
'clarusjs': patch
---

`clarusjs check` finds what renders in the browser (islands' children, client routes) in one walk of the imports instead of one walk per island and per client page (#887).
