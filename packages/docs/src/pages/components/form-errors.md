---
title: "Form errors"
group: "Components"
order: 32
description: "The summary after a failed submit: an alert of links, each focusing its field."
---

# Form errors

<p class="td-lead">The summary a form shows above it after a failed submit. Each message is a link that focuses its field.</p>

<part-form-errors />

```tscl
@import uiFormErrors from '@clarusjs/ui-primitives/form-errors.tscl'

@if (f.submitted) {
  <ui-form-errors [errors]="f.errors" />
}
```

- **`errors`**: `{ path, message }[]`, as the [forms engine](/guide/forms)'s `f.errors` has them. **`title`** is its heading.
- **Each link goes to its error's field:** the engine's `f.errors` carry each field's id, so the summary needs nothing else.
- **Show it after a submit** (`f.submitted`), not while someone types: the engine focuses the first invalid field, which reads that field's message, and the summary lists them all. It isn't an alert, so it doesn't talk over that field.
- **`ids`** {deprecated=0.8.0} is no longer needed (each error's own id makes its link); it's removed in 2.0.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
