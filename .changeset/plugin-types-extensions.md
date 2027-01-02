---
"clarusjs": patch
---

`.clarusjs/plugins.d.ts` imports each provided module with its extension (`.js` for a `.js` or `.ts` file, `.mjs` for `.mjs` or `.mts`), so it type-checks under `moduleResolution: NodeNext` (it was TS2835 once per plugin module) as well as Bundler (#2246).
