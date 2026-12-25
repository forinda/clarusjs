---
'clarusjs': minor
---

A prerendered page's fragment (`index.frag.html`) now lists the modules its islands import, as `<link rel="modulepreload">` after its build id, and the fragment navigator imports them along with the islands. On a fragment navigation an island's whole import graph loads at once, instead of one import level per round trip (#906). Lazy islands (`attach`) are left out, and server routes' fragments carry no list yet. **HTML contract:** fragments gain these links. It's an addition: an older navigator ignores them.
