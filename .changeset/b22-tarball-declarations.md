---
'clarusjs': patch
'@clarusjs/content': patch
'@clarusjs/editor': patch
---

The published packages ship only the type declarations their exports reach. The others (internal modules no import can name, since `exports` hides them) are left out: clarusjs's tarball is 21 KB smaller. No change to any type an import sees.
