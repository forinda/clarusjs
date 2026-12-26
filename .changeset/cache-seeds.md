---
'clarusjs': minor
---

`seed(query, params, value)` from `clarusjs/fetch/cache` sends server data to the browser's fetch cache (#838 P4). Called in `load()` or `<script server>`, it writes the value as the query's cached answer for those params in the page's data block, with the render time. A resource of that query and those params starts from it with no request. A seed replaces an answer the tab cached before the page was rendered, so data the server rendered now beats an older answer from an earlier visit. Outside a page render it does nothing. Queries also get `key(params)`, the cache key of an answer. Private-looking keys in a seed are warned about, as they are in island props.
