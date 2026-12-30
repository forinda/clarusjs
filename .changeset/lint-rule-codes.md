---
'clarusjs': patch
---

Lint rules have codes (#2076): each built-in rule's findings give its code, `CL0080` to `CL0098`, as `code` on each `LintMessage` beside its `rule`, with an explanation each (`clarusjs explain CL0083`, and clarusjs.com/errors). `one-root` and `deprecated-factory` have the codes of the compile errors that enforce the same rules, `CL0049` and `CL0050`. `clarusjs check` gives a lint finding its `id`, `url` and frame as it does a coded error's, so the MCP server's `check` names its page too. The rule's name stays what lint levels and ignore comments use, and a project's own rules have names only.
