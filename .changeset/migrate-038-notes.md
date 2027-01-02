---
"clarusjs": patch
---

`clarusjs migrate` notes what 0.38 changed without an error: each `(group)` folder under `src/pages`, whose pages moved out of it in the URL, and, with `head.titleTemplate` set, each page whose `<cl-head>` `<title>` the template now wraps. It said "Nothing to migrate." (#2243)
