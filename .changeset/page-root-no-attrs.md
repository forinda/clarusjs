---
"clarusjs": patch
---

A page's own root takes no attributes from its props either (#1893): a route param or a `load()` field named like an attribute (`id`, `hidden`, `role`, `data-*`) no longer renders on the page's root element, on the server or in the client router, so a `load()` returning `{ hidden: true }` can't hide the page. This changes what 0.43.0 documented ("a route field named `data-x` or `id` still reaches the element"): write the attribute in the template (`<article [id]="slug">`) to keep one.
