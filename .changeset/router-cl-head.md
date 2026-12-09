---
'clarusjs': patch
---

Client routes: a navigation moves the page's `<cl-head>` tags, and the `<meta>` tags of its own `<head>` (a layout's description), into `<head>`, in place of the previous page's tags with the same key (description, canonical, `og:*`, `twitter:*`, viewport), and no longer leaves the `<cl-head>` element in the body. A key the next page doesn't set is removed rather than kept from the previous page. When the page head and `<cl-head>` both set a key, the `<cl-head>` tag wins, as on a full load.
