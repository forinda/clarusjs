---
title: "Number field"
group: "Components"
order: 17
description: "A native number input between − and + buttons: PageUp and PageDown, Home and End, the wheel if you want it, values on the step grid."
---

# Number field

<p class="td-lead">A number input between − and + buttons. It's a native one, so its role, typing, ↑ ↓ and validation are the browser's; the island adds the buttons and more keys.</p>

**Styled:** [Number field on ui.clarusjs.com](https://ui.clarusjs.com/components/number-field), ready to copy, in plain CSS or Tailwind.

<part-number-field />

```tscl
@import uiNumberField from '@clarusjs/ui-primitives/number-field.tscl'

<ui-number-field id="qty" label="Quantity" [min]="1" [max]="99" [(value)]="qty" />
<ui-number-field id="price" label="Price" [step]="0.5" [format]="{ style: 'currency', currency: 'EUR' }" locale="de-DE" [(value)]="price" />
```

- **`[(value)]`** binds the number: `null` while the field is empty. **`min`**, **`max`**, **`step`**, **`name`**, **`placeholder`**, **`required`** and **`disabled`** are the input's.
- **Steps** land on the step grid, counted from `min`, and stay within `min` and `max`. The − and + buttons are named from the label ("Decrease Quantity").
- **`format`** (`Intl.NumberFormat` options, with **`locale`**, `'en'` unless given) shows the value in that form beside the field and as its `aria-valuetext`. The locale is fixed so the server and the browser write the same text.
- **Keyboard:** ↑ ↓ by a step, PageUp and PageDown by ten, Home and End to `min` and `max`; with **`wheel`**, the mouse wheel while it has focus.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
