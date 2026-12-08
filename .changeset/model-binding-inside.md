---
"clarusjs": patch
---

Type checking: a two-way binding may write inside a model, `[(value)]="value.street"` (an object model) and `[(value)]="address.street"` in `@for (address of value)` (a list model), as the forms guide shows. Such a write goes back to the parent copy-on-write, but check reported "Cannot assign to 'street' because it is a read-only property". A script's `value.street = …` is still an error, and so is a binding inside a read-only input.
