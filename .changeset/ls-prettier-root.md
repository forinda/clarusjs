---
"@clarusjs/language-server": patch
---

Format Document in a monorepo app uses the Prettier config at the root of the trusted folder, as `prettier --write` does, instead of formatting with no config (#2063).
