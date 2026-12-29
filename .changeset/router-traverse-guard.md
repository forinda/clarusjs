---
"clarusjs": minor
---

Client navigation (the router and fragments): Back or Forward between history entries of the page shown, made by its own `history.pushState()`, is left to the page, instead of fetching the page again and swapping it in (which reset its islands). A `beforeNavigate()` hook that throws or rejects cancels the navigation and reports its error; a throw let it go on, and a rejection loaded the destination. A `<script>` in a page's `<cl-head>` running on full loads only is documented (#1946).
