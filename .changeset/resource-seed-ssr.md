---
"clarusjs": minor
---

On the server, a `resource()` on a key the render seeded (`seed(query, params, value)` in `load()`, a component loader or `<script server>`) renders the seeded answer instead of its loading state, so the server's HTML and the attached island agree from the first byte. Before, the HTML showed the loading state until the island attached (#838).
