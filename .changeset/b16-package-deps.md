---
'clarusjs': patch
---

Packages work in a Vite app with no `ssr` or `optimizeDeps` config:

- `@clarusjs/*` packages are bundled for server rendering, so a page that imports `@clarusjs/editor` no longer fails with "Stripping types is currently unsupported for files under node_modules" (#1163): `@clarusjs/ui-primitives` ships TypeScript sources, which the editor's JavaScript imports.
- In dev, the imports of components shipped in packages (`@clarusjs/editor/components/field.tscl`) are pre-bundled with the app's dependencies (#1166). Vite's scan never reads a `.tscl` under `node_modules`, so they loaded raw next to the app's pre-bundled copies: two copies of ProseMirror's model, and "Can not convert <"H"> to a Fragment" on every keystroke.
