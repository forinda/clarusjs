---
"clarusjs": patch
---

The prerender and the build's endpoint description run with Node's usual globals: they ran under `node -e`, which adds the built-in modules (`path`, `fs`, `url`, `os`, `util`…) as globals, so a page reading an undeclared `path` built fine and failed as a server route (#2226).
