---
'clarusjs': minor
---

With `env` pointing at a contract module (`clarusjs({ env: './src/env.ts' })`), `.clarusjs/env.d.ts` declares the names the contract declares, and each plugin's contract too, so code reads `process.env` and `import.meta.env` typed without importing the contract. A required name is a `string`. A name with `.optional()` or `.default()` is `string | undefined`, because a default is the parsed value's and never reaches `process.env`. The build, dev and `clarusjs check` write it. Before, a contract typed no variables (#2172).
