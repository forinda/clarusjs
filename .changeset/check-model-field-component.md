---
'clarusjs': patch
---

`clarusjs check` accepts a model's field bound two ways on a component's tag (`<name-field [(value)]="value.city" />`), as it already did on an `<input>`: the write goes to the parent. A read-only input bound that way is still refused (#1826).
