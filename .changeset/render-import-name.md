---
'clarusjs': patch
---

A component's script can import a name the compiled module also exports: `render`, `fills`, `attach` or `ready` (#1861). The compiled module used to declare its own `render` (and `attach`) at the top, so `import { render } from '../draw.ts'` passed `clarusjs check` and then failed the build with "Identifier `render` has already been declared". The module now declares them under internal names and exports them as before.
