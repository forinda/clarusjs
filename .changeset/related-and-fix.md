---
'clarusjs': patch
---

Errors name their other places and carry a certain fix (#2076): a `ClarusError` about two places has `related` (`{ file, line, column, label }`: a name's first declaration, the first `<script>`, `defProps()`, `@extends`, `@attrs` or spread, a slot's first fill, where a still-open block began), and one with a fix that's certainly right has `fix`, edits as a lint finding's (a repeated import's removal, a factory's old name renamed). The message is unchanged. `clarusjs check --json` gives both, its text output prints a note under the frame, and `check --fix` applies a template error's fix. `applyFixes()` takes anything with a `fix`.
