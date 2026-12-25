---
title: "Form errors"
group: "Components"
order: 32
description: "The summary after a failed submit: an alert of links, each focusing its field."
---

# Form errors

<p class="td-lead">The summary a form shows above it after a failed submit. It's an alert, so a screen reader reads it as it appears, and each message is a link that focuses its field.</p>

<part-form-errors />

```tscl
@import uiFormErrors from '@clarusjs/ui-primitives/form-errors.tscl'

@if (tried) {
  <ui-form-errors [errors]="f.errors" [ids]="{ email: 'signup-email' }" />
}
```

- **`errors`**: `{ path, message }[]`, as the [forms engine](/guide/forms)'s `f.errors` has them. **`title`** is its heading.
- **`ids`** maps a path to its field's id where they differ; otherwise the path is the id.
- Show it after a submit, not while someone types: the engine focuses the first invalid field, and the summary lists them all.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
