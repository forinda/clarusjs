---
"@clarusjs/language-server": minor
"clarusjs": patch
---

Renaming a component's prop renames it everywhere (#878): from its declaration (an `@input`, a `defProps<T>()` key, a model), a read in the component or an attribute where the component is used, the language server renames the declaration, the component's reads (`props.x`, and the local `x` where it has one) and `x="…"`, `[x]` and `[(x)]` on each of its tags, in every project of the workspace. TypeScript 7.1 refused it before. The content mapper (`clarusjs mapper`) no longer maps an input's local onto its declaration for rename, so a rename from a read can't write `heading: renamed` over `@input heading` or `const { renamed } = defProps<{ title: string }>()`; the local still hovers. A shorthand read (`{ name }`) keeps its key, `props['name']`, a quoted key and a `defProps()` default's key follow the prop, strings, regular expressions and template text keep the old name, and a name the component declares again (a parameter, an `@for` item) declines the rename.
