---
"clarusjs": minor
---

`render(c, { attach: 'modes' })` from `clarusjs/testing` keeps each island's attach mode, run by the page loader's own schedule: an `attach="interaction"` island stays unwired until its first use, which is then replayed. `attach()` on the result attaches the islands still waiting (or one given), the way to test `attach="visible"` in happy-dom (#2197).
