---
'clarusjs': patch
---

The `LintRule` type includes the built-in `multi-word-name` rule, so `lint: { 'multi-word-name': 'off' }` is typed as a built-in rule's level. A test now checks that the type names every built-in rule.
