---
'clarusjs': minor
---

`defAttrs()` in the script form (#825 P5): `const attrs = defAttrs<'input'>()` takes the attributes a parent passes, and the component places them with `[...]="attrs"` (a field wrapped in a `<div>` with its label puts them on its `<input>`). Its root no longer takes them. The tag decides which names pass, as `@extends` does (plus `id`, `role`, `data-*`, `aria-*`), and `clarusjs check` types them on the parent's tag; `defAttrs()` without a tag takes the usual names only. One per component, not beside `@extends`. The script form gains it as an addition.
