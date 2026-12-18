---
'clarusjs': patch
---

`clarusjs check` types an input named like a passed attribute (`id`, `role`, `lang`…) by the component's own declaration: `defProps<{ id: number }>()` with `<userCard [id]="42">` was `Type 'number' is not assignable to type 'never'` (#870).
