---
'clarusjs': minor
---

With `fragments: true`, a tab opened before a deploy no longer mixes two builds' code (#923). Built pages and fragments carry the build's id (`<meta name="cl-build">`, a hash of the client entries' URLs); when a fragment's id differs from the page's, the navigator loads the page normally instead of swapping it in. Before, the new page's islands imported the new build's modules beside the old ones: two copies of a shared store, or of the runtime after an upgrade.
