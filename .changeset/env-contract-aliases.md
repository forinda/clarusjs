---
'clarusjs': patch
---

An env contract (`env: './src/env.ts'`, `defineEnv()`) imports through the project's tsconfig `paths` and the app's `resolve.alias`, as every other module does (#2129). It was loaded before Vite's module graph with neither, so `import { isProd } from '@/common/env'` failed with a bare resolution error. An import that still doesn't resolve now names the contract and says how it's loaded.
