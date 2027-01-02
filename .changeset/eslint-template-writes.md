---
"@clarusjs/eslint-plugin": patch
---

`prefer-const` (and its `--fix`) leaves as `let` any top-level `let` the template writes, not only a `state()`: `let q = ''` with `[(value)]="q"`, or `let n = 0` with `(click)="n++"`, became `const`, which threw on input or click (#2245).
