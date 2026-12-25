---
title: "Sortable list"
group: "Components"
order: 25
description: "Reorder by dragging or the keyboard: Space picks up, arrows move, Space drops, Escape cancels, each step announced."
---

# Sortable list

<p class="td-lead">A list you reorder by dragging (pointer or touch) or with the keyboard, each step announced to screen readers. Items slide to their new places, except for visitors who ask for less motion.</p>

**Styled:** [Sortable list on ui.clarusjs.com](https://ui.clarusjs.com/components/sortable-list), ready to copy, in plain CSS or Tailwind.

<part-sortable-list />

```tscl
@import uiSortableList from '@clarusjs/ui-primitives/sortable-list.tscl'

<ui-sortable-list label="Priorities" [labels]="names" [(value)]="order" />
```

- **`[(value)]`** binds the order, a list of values; **`labels`** gives each value its text (the value itself otherwise). **`label`** names the list.
- **Keyboard:** Tab to an item, Space picks it up, ↑ ↓ move it, Space drops it, Escape puts it back.
- Built on the `dragDrop` behaviour of `@clarusjs/ui-primitives`, which you can use on your own markup with [`[use]`](/guide/ui-primitives).

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
