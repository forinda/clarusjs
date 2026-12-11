---
'clarusjs': patch
---

Editing one row of a long `@for` is much faster (#1299). A two-way binding into a row (`[(value)]="rows[$index].name"`) now writes a path write (only that item is copied), and a `@for` whose keys come out the same, in the same order, gives each row its item without the keyed diff, the reorder pass or a copy of the list. Measured in Chromium on 10,000 rows (median of 25): 4.4 → 0.7 ms per keystroke, 3.2 → 0.5 ms per row toggle. No bytes added.
