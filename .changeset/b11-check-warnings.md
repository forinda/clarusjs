---
'clarusjs': patch
---

`clarusjs check` reports the compiler's warnings (#874), which only the build printed before: an island's `@for` without `track`, a state changed in place (`items.push(…)`), a name starting with `__cl_` in an island's `@for`, and the others the compiler warns about. They are warnings with code `clarus`, in the text output, `--json` and the MCP `check` tool (the editor already showed them), and left out on a line where TypeScript already reports an error. One a lint rule reports at the same place (`one-root`) is reported once, as the lint rule's.

**`--strict` fails on them**: a project that passed `clarusjs check --strict` with such a warning fails it now. Fix what is reported (the message says what to write), or drop `--strict`.
