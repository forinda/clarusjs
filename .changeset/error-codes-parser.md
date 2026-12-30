---
'clarusjs': patch
---

Error codes, first part (#2076): the template parser's own errors have stable codes, `CL0001` to `CL0027`, as `ClarusError.code`, and each code has an explanation (what happened, why the rule exists, a wrong and a right example).

- `clarusjs explain CL0019` prints it, offline: the explanations ship in the package (`errors/`). `--json` gives the code, title, area, version, URL and text.
- `clarusjs check --json` gives a coded error's `id` and `url` (`code` stays `clarus`); its text output follows the error's line with the source line, a caret and where the code is explained.
- The docs site has a page per code at `https://clarusjs.com/errors/CL0019`.

Messages read as before. Codes are stable from here: never reused or renamed, only deprecated. Errors the parser passes on from a script's TypeScript or a `<style>` check, and the rest of the compiler's, have no code yet (`code` is undefined): they and the lint rules get codes in the next parts.
