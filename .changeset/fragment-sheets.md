---
"clarusjs": patch
---

A page's own stylesheets and `<style>`s (a `<cl-head>`'s, say) travel with its fragment, as they do with a client route: arriving by fragment navigation no longer shows it unstyled. A `<style>` a fragment brings is added once and leaves with the page that brought it (#1968).
