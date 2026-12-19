---
'clarusjs': patch
---

`clarusjs check` checks an element spread (`[...]="{ … }"`) as it checks attributes written one by one: a name the element has no attribute for (`hreff`, `className`, a handler like `onclick`) and a value a single attribute would refuse (`disabled: 'nope'`) are reported. `data-*` and `aria-*` names, `class`, `style` and `for` pass; a spread of a `Record<string, …>` is accepted as before.
