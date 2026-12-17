# @clarusjs/devtools

Devtools for [clarusjs](https://clarusjs.com) apps while `vite dev` runs. Nothing of it reaches a build.

```sh
pnpm add -D @clarusjs/devtools
```

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import { clarusjsDevtools } from '@clarusjs/devtools'

export default defineConfig({ plugins: [clarusjs(), clarusjsDevtools()] })
```

Work in progress: see [#1647](https://github.com/forinda/clarusjs/issues/1647).
