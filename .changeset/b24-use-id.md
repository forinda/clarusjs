---
'clarusjs': minor
---

New: `useId()` from `clarusjs/runtime` returns an id unique on the page, for `<label for>`, `aria-describedby`, `aria-controls` and SVG references (#1526). On the server each request counts from `cl-0`, so a page (and a prerendered build) renders the same ids every time, and requests never share the count. In an island, a top-level `const id = useId()` goes to the browser with the island's state and attach reuses it; ids made in the browser are `cl-b0`, `cl-b1`…. A script that only makes ids this way is not an island: the component still ships nothing.
