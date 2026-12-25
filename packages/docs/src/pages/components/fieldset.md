---
title: "Fieldset"
group: "Components"
order: 31
description: "A native fieldset and legend around related fields: disabled is the browser's, an optional description, invalid fields mark it in CSS."
---

# Fieldset

<p class="td-lead">A native <code>&lt;fieldset&gt;</code> and <code>&lt;legend&gt;</code> around related fields. No JavaScript: disabling and the group's name are the browser's.</p>

**Styled:** [Fieldset on ui.clarusjs.com](https://ui.clarusjs.com/components/fieldset), ready to copy, in plain CSS or Tailwind.

<part-fieldset />

```tscl
@import uiFieldset from '@clarusjs/ui-primitives/fieldset.tscl'
@import uiField from '@clarusjs/ui-primitives/field.tscl'

<ui-fieldset legend="Shipping address" id="ship" description="Where the parcel goes.">
  <ui-field id="street" label="Street" [(value)]="address.street" />
  <ui-field id="city" label="City" [(value)]="address.city" />
</ui-fieldset>
```

- **`legend`** names the group; **`description`** goes under it, linked by `aria-describedby` (give the fieldset an **`id`**).
- **`[disabled]`** is the browser's: every control inside is disabled and left out of the form.
- **Styling:** invalid fields inside roll up in CSS, `[data-part='fieldset']:has([data-invalid])`, where each [field](/components/field) marks itself invalid.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
