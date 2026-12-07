---
'clarusjs': patch
---

The island loader only imports island modules from the page's origin or the loader's own (an asset origin). It imports
`src` resolved against the page, the same URL the check approved, and an island refused its module fails the islands
it holds content for, as a failed load always did.
