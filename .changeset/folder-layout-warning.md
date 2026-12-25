---
'clarusjs': patch
---

With several page folders, `vite build` and `clarusjs check` (code `no-effect`) warn when one page folder has a root `+layout.tscl` and another, with pages, has none (#1820). Layouts go by folder and guards by URL, so a site split into folders silently lost its layout on the moved pages. A config layout for every page (`layouts: [{ layout }]`) silences the warning. The routing guide's "Other page folders" now says what layouts do.
