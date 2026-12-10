---
'clarusjs': patch
---

A `@for` whose rows trade places, or with one row dragged elsewhere, moves only those rows (#1301 P7): two rows swapped in a list of 1,000 moved every row between them, and a row dragged forward every row it passed. Other reorders are unchanged. Adds 76 B gzip to pages with a `@for`.
