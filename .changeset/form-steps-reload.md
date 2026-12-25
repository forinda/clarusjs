---
'clarusjs': patch
---

A multistep form opened on a later step (a reload, or a link to `#plan` in a new tab) now opens the first earlier step that isn't valid, and replaces the hash so Back doesn't lead to the later step (#1842). A form whose earlier steps are filled still opens on the step in the hash.
