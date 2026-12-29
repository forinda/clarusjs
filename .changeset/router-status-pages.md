---
"clarusjs": patch
---

A guarded client route whose data answers 401, 403, 410 or another error status shows the site's page for that status (`src/pages/403.tscl`) when there is one, else its 500 page; before, every status but 404 showed the 500 page (#1949).
