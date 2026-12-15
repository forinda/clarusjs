---
'clarusjs': patch
---

The build warns about a same-origin link outside the base once per link, with how many pages have it and a few of them (`… in 29 pages: src/pages/a.tscl:12, …`), instead of once per page and per occurrence.
