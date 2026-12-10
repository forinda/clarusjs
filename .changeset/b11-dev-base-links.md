---
'clarusjs': patch
---

The dev server under a Vite `base` (`base: '/docs/'`) links a page's stylesheets, its components' stylesheets, the island loader, islands' modules, the router, the fragment navigator and client pages' render modules under the base, as the build does. Before, they were linked from the root and the page showed unstyled and without its islands (#1170).
