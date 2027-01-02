---
"clarusjs": patch
---

`render()` from `clarusjs/testing` says what to do when it's misused: given a plain `x.tscl` import (the browser side, in a DOM test), it names the `x.tscl?render` import; in a test with no DOM, the `// @vitest-environment happy-dom` line. Before, `component.render is not a function` and `document is not defined` (#2204).
