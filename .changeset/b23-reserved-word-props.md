---
'clarusjs': patch
'@clarusjs/eslint-plugin': patch
---

A prop named with a reserved word (`class`, `default`, `for`, `let`…) in `const props = defProps<T>()` now works when read as `props.class`, on the server, in the island and in `clarusjs check` (#1473; based on #1457 by @feiiiiii5). An `@input` with such a name stays an error, now saying to declare it in `defProps<{ class: … }>()` and read `props.class`; renaming a prop in a destructuring (`const { label: l } = defProps<T>()`) says to read `props.label`. The ESLint plugin's type-aware mode no longer fails to parse such a component.
