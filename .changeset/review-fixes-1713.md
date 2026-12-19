---
'clarusjs': patch
---

Review fixes (#1713): a client navigation cancelled while another is still checking whether it's current no longer takes out the stylesheet that one waited on; a form whose schema declares an `unknown` output types `parsed` as `unknown` (only a form without a schema gets the values' type); `clarusjs migrate`'s `vite.config` rewrite handles comments, a trailing argument comma and semicolons, and leaves a config with a shadowed `clarusjs`, a taken adapter name, a spread or a repeated `adapter` key as it is, with a note.
