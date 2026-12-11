---
'clarusjs': patch
---

With fragments on, a page whose `data-cl-swap` region leaves `aria-current` outside it (a layout's active link) gets a server warning, once per site. Only the region changes on a navigation, so that link goes on naming the first page. The fragment navigation and layouts guides now say what stays the same outside the region (#849).
