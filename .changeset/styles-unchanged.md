---
'clarusjs': patch
---

`vite build` no longer rewrites `.clarusjs/styles.css` when its content is unchanged (the config hook runs once per environment), so file watchers aren't woken for nothing (#1051).
