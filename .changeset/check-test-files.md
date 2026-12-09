---
'clarusjs': patch
---

`clarusjs check` type-checks test files next to components: `import { render } from './x.tscl'` is typed with the component's props, `attach` (a DOM environment's import) is known, and `x.tscl?render` imports resolve through `.clarusjs/render.d.ts`, which an app's tsconfig can include. Before, the testing guide's own tests failed the check with "has no exported member 'render'".
