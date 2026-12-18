---
'clarusjs': minor
---

A folder named in parentheses (`src/pages/(marketing)/pricing.tscl`) is still part of the URL (`/(marketing)/pricing`), but the dev server, the build and `clarusjs check` now warn once per such folder: from the next breaking minor it's a route group and leaves the URL (`/pricing`). Rename the folder to keep the segment.
