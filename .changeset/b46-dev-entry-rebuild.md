---
'clarusjs': patch
---

`vite dev` generates its server entry again after an edit only when the edit can change it: a `.tscl` file's imports, tags, stylesheet imports, data imports, layout opt-out or whether it has styles. A text-only edit re-renders without it. Other files, added and removed files, and anything that doesn't parse still rebuild it.
