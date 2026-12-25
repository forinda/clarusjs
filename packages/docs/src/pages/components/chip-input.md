---
title: "Chip input"
group: "Components"
order: 23
description: "Values typed into one field, each a chip: Enter or a comma adds, Backspace removes the last, a hidden input per value for forms."
---

# Chip input

<p class="td-lead">Values typed into one field, each becoming a chip: tags, email addresses. Enter or a comma adds what's typed, and each chip has a remove button.</p>

**Styled:** [Chip input on ui.clarusjs.com](https://ui.clarusjs.com/components/chip-input), ready to copy, in plain CSS or Tailwind.

<part-chip-input />

```tscl
@import uiChipInput from '@clarusjs/ui-primitives/chip-input.tscl'

<ui-chip-input id="tags" label="Tags" name="tag" [(values)]="post.tags" />
```

- **`[(values)]`** binds the list; with **`name`**, a hidden input per value sends them with a form. **`id`**, **`label`**, **`placeholder`** and **`hint`** (linked by `aria-describedby`).
- **`(change)`** comes first on each add or removal, with `{ value, added }`; `$info.reason` is `'add'` or `'remove'`, and `$info.cancel()` stops it: `(change)="if ($event.added && !valid($event.value)) $info.cancel()"`.
- **Keyboard:** Enter or a comma adds; Backspace in the empty field removes the last chip; each chip's × is a button.
- **Styling:** `data-part` `chip-input`, `label`, `control`, `chip`, `input` and `hint`.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
