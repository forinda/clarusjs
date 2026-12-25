---
title: "Autocomplete"
group: "Components"
order: 24
description: "A text field with suggestions: what's typed is the value; arrows through the matches, Enter takes one, completion in place if you want it."
---

# Autocomplete

<p class="td-lead">A text field with suggestions. Unlike the <a href="/components/combobox">combobox</a>, which makes you pick one of its options, what's typed is the value; the suggestions only help.</p>

**Styled:** [Autocomplete on ui.clarusjs.com](https://ui.clarusjs.com/components/autocomplete), ready to copy, in plain CSS or Tailwind.

<part-autocomplete />

```tscl
@import uiAutocomplete from '@clarusjs/ui-primitives/autocomplete.tscl'

<ui-autocomplete id="city" label="City" name="city" [suggestions]="cities" [(value)]="address.city" />
```

- **`[(value)]`** binds the text; **`name`** sends it with a form. **`suggestions`** are strings; those containing what's typed are listed.
- **`inline`** also completes in place: the first suggestion starting with what's typed fills in, the rest selected so typing on replaces it.
- **From a server:** fetch new suggestions when the value changes and pass the list in.
- **Keyboard:** ↓ ↑ move through the matches, Enter or a click takes one, Escape closes the list, Tab leaves with the text as it is. It's WAI-ARIA's combobox with list autocomplete (`aria-autocomplete` `list`, or `both` with `inline`).

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
