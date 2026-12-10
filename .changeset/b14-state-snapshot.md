---
'clarusjs': minor
---

New lint rule `state-snapshot` (#883 S2): a top-level `const` or `let` in a `<script>` whose value is worked out once from a signal and shown by the template (`const doubled = count * 2`) is a warning, since it never follows the signal. `clarusjs check --fix` (and the editor's quick fix) wraps it in `derived(() => …)`. Reads inside functions, a signal's own initial value, `form(x)` from `clarusjs/forms` and values the template never shows aren't reported. `LintRule` gains the name.
