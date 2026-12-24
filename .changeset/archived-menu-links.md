---
'@clarusjs/theme-docs': patch
---

Versioned docs: picking another version from an archived version's menu no longer 404s. Built under its own base (`/v0.37/`), an archive's menu linked to `/v0.37/v0.35/…`; `clarusjs-docs-versions fetch` now points those links at `/v0.35/…`, for archives already published too.
