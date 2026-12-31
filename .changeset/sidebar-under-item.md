---
'@clarusjs/theme-docs': patch
---

A page that isn't in the sidebar but sits under an item's path (`/errors/CL0003` under `/errors`) now gets that item's sidebar (#2142). Before, it had none unless its first path segment named a section. The closest item wins, matched by whole path segments. A root `/` item is no page's parent.
