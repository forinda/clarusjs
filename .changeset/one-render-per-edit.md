---
"clarusjs": patch
---

In dev, when one edit changes several islands at once (a `.ts` file they all import), the page is fetched from the dev server once and every island swaps from that one render, instead of the page being rendered again for each island.
