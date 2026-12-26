---
'clarusjs': minor
---

Page fragments (`index.frag.html`, used by fragment navigation) and client route data (`__data.json`) are sent with `X-Robots-Tag: noindex` by default, through `_headers`. They hold a page's content at a second URL, so search engines no longer index them apart from the page. They are not blocked in robots.txt, so crawlers still follow the page's links.
