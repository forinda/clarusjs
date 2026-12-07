---
'clarusjs': minor
---

The script form's factories are renamed (#944): `props()`, `model()`, `events()` and `context()` are now `defProps()`, `defModel()`, `defEvents()` and `defContext()`, so a binding can keep its natural name without reading as a self-reference: `const props = defProps<T>()`, `let value = defModel<string>(() => '')`, `const emit = defEvents<T>()`, `const theme = defContext(themeKey)`. Same arguments, types and rules.

- **The old names still compile for this minor,** each call with a located warning naming the new one: a compile warning in `vite dev` and `vite build`, and the new lint rule `deprecated-factory` (a warning, with a fix) in `clarusjs check`, editors and the ESLint plugin. **They become an error in the next minor** (that change will be marked Breaking).
- **`clarusjs migrate` renames the calls** (only the factory calls; a call whose new name the script already declares is left and listed), and the script form it writes from directives uses the new names. `clarusjs check --fix` applies the same rename.
- **`factory-shadow`** covers the new names: a script's own `defProps` (an import, a function) hides the factory, as `props` did.
