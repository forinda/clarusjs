---
"clarusjs": patch
---

A `resource()` made while HTML is rendered in the browser (an island rendering a child component, or `render()` from `clarusjs/testing`) is the server's copy: it shows its loading state and fetches nothing, as on the server. Before, `render(c, { attach: false })` in a DOM test made real requests and left the resources running, refetching after `unmount()`, and an island re-rendering a child fetched its data twice (#2185).
