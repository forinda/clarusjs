---
title: "Listbox"
group: "Components"
order: 16
description: "A list of options on its own: one pick or several, in groups, filtered by an input that keeps focus; arrows, Home and End, typeahead."
---

# Listbox

<p class="td-lead">A list to pick from that stays on the page, for a filterable list, a command palette or a transfer list. Focus stays on one element and <code>aria-activedescendant</code> names the option the keys are on.</p>

**Styled:** [Listbox on ui.clarusjs.com](https://ui.clarusjs.com/components/listbox), ready to copy, in plain CSS or Tailwind.

<part-listbox />

```tscl
@import uiListbox from '@clarusjs/ui-primitives/listbox.tscl'

<input id="cmd-q" aria-label="Search commands" [(value)]="q" />
<ui-listbox id="cmd" label="Commands" input="cmd-q" [query]="q" [options]="commands" (select)="run($event.value)" />
```

- **`options`**: `{ value, label, description?, disabled?, group? }[]`; options with a `group` sit under its label.
- **`[(value)]`** binds the pick; with **`multiple`**, **`[(values)]`** binds the picks. **`(select)`** sends `{ value, selected }` on each.
- **`input`** is the id of an input of yours that keeps focus while the keys move through the list; bind its text to **`query`**, which filters by label and description. **`empty`** is said when nothing matches ("No match").
- **Keyboard:** ↑ ↓ move, Home and End jump, Enter (and Space on the list itself) picks, typing a letter goes to the option starting with it. Disabled options are skipped. Without `input`, the list is one Tab stop.
- **Styling:** `data-highlighted` on the option the keys are on, `aria-selected` on picks.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
