---
'clarusjs': patch
---

`clarusjs serve` no longer serves dotfiles (except `/.well-known/`) or files linked from outside `dist/client`, matching `vite preview`.
