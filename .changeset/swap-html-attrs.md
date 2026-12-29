---
"clarusjs": patch
---

Client navigation: `<html data-cl-navigating>` stays on through a client route's swap until the navigation ends, as the docs say; a fragment swap to a page with no `lang` or `dir` removes the attribute instead of setting `lang=""`; and a page's `hreflang` alternate links come with its fragment and replace the last page's (#1945).
