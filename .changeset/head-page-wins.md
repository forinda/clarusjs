---
'clarusjs': minor
---

A page's `<cl-head>` tags now win over its layouts', wherever a layout puts its own `<cl-head>` (before, a layout's after its `<slot />` won). A page's `<cl-head>` `<title template>` gets the site's `head.titleTemplate`; `template="false"` keeps a title as written. From the next breaking minor the template wraps a page's title by default: in dev, a page title without `template` or `template="false"` warns once.
