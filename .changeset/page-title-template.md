---
"clarusjs": minor
---

**Breaking:** the site's title template (`head.titleTemplate`) now wraps a page's own `<cl-head>` `<title>`, on the server and on client navigation (#850). With `'%s · Acme'`, `<title>Pricing</title>` is `Pricing · Acme`. Before, a page's title was used as written unless it had `template`, and the dev server warned once per page. Write `<title template="false">` to keep one as written. A layout's `<cl-head>` title is unchanged: as written unless it has `template`.
