---
"clarusjs": patch
---

Builds and the dev server are faster: the automatic component names (your `src/components/` and libraries') are worked out once, not on every compile. A docs-sized build asked for them about 1,400 times, about 13 s of CPU; in dev each edit waited on them. In dev they are worked out again when a file is added or removed, and in `vite build --watch` on each rebuild. A library installed while the dev server runs needs a restart.
