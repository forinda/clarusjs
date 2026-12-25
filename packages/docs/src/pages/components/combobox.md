---
title: "Combobox"
group: "Components"
order: 7
description: "An input that filters a list as you type: one pick or several, options from the server, and a change the parent can cancel."
---

# Combobox

<p class="td-lead">An input that filters a list as you type: one pick or several, options from the server, and a change the parent can cancel.</p>

**Styled:** [Combobox on ui.clarusjs.com](https://ui.clarusjs.com/components/combobox), ready to copy, in plain CSS or Tailwind.

<ui-gallery part="combobox" />

```tscl
@import uiCombobox from '@clarusjs/ui-primitives/combobox.tscl'

<ui-combobox [id]="'fruit'" [label]="'Fruit'" [options]="fruits" [(value)]="form.fruit" />
```

- **`multiple`** with `[(values)]`; **`src`** for options from the server. Sends **`(change)`**, which a parent can cancel. See [Forms](/guide/forms#a-combobox).
- **`name`** sends the pick with a form, as a hidden input (one per pick with `multiple`). Picking needs JavaScript, so those inputs stay disabled until the combobox attaches. A form that must work without it keeps a `<select>` with the same name and options, and once the combobox's `<cl-island>` has `data-cl-ready`, hides **and disables** it: a hidden control is still sent, a disabled one isn't, so the form posts one or the other.
- The list scrolls to keep the highlighted option in sight as the keys move it.
- **Styling:** parts `combobox`, `label`, `control`, `chip`, `input`, `listbox`, `option` (`data-highlighted` on the active one), `status`.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
