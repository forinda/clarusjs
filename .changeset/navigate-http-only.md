---
"clarusjs": patch
---

`navigate()`, and an address a `beforeNavigate` guard returns, go only to `http:` and `https:` addresses (or ones relative to the page): another scheme is refused with a `TypeError` (#1887).
