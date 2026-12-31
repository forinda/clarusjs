---
'clarusjs': patch
---

On Windows, a project under a short-named folder (`C:\Users\RUNNER~1\…`, as some temp folders and CI runners are) now gets its sitemap `lastmod` dates from git, and an env contract that fails to load is named by its path in the project, not one climbing out of it (#2132, #2129).
