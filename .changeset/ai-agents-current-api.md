---
'@clarusjs/ai': patch
---

The `AGENTS.md` section that `clarusjs-ai agents` writes, and the skill, teach the current server API (#1823): endpoints with `defineHandler()` and a schema, `files` and `bodyLimit` for uploads, `fail()` for field errors, and islands calling them with `api()`, `action()` and `upload()` from `clarusjs/fetch` instead of a hand-written `fetch()`. Also one line each on `@clarusjs/ui-primitives` and on environment variables (`clarusjs/env`). The old endpoint and form examples are replaced, not added to.
