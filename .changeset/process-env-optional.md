---
"clarusjs": minor
---

**Breaking** (types): `.clarusjs/env.d.ts` declares the env option's and env contracts' names on `NodeJS.ProcessEnv` as optional and writable (`API_KEY?: string | undefined`), as Node declares its own. Since 0.47.0 a required contract name made every `ProcessEnv` object, a `spawn()` call's `env`, and a test's `process.env.X = …` or `delete process.env.X` a type error (TS2741, TS2769, TS2540, TS2704). `process.env.X` now reads as `string | undefined`: the build still checks required names before the server answers, and the contract's `env.server` gives them as required, parsed values. `import.meta.env` is unchanged (#2187).
