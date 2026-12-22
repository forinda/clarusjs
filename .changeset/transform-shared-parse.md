---
'clarusjs': patch
---

The transform's import check reads a component's shared parse instead of parsing it again: one parse less per component and environment in a build (about 0.15 to 0.35 s of the docs site's build) (#887).
