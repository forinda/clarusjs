---
title: "Toggle and toggle group"
group: "Components"
order: 21
description: "A button that's on or off (aria-pressed), and toggles that belong together: one Tab stop, arrow keys, one pressed or several."
---

# Toggle and toggle group

<p class="td-lead">A button that's on or off, and a group of toggles that belong together, such as text alignment. The server writes <code>aria-pressed</code>, so nothing changes when the island attaches.</p>

**Styled:** [Toggle and toggle group on ui.clarusjs.com](https://ui.clarusjs.com/components/toggle), ready to copy, in plain CSS or Tailwind.

<part-toggle />

```tscl
@import uiToggle from '@clarusjs/ui-primitives/toggle.tscl'
@import uiToggleGroup from '@clarusjs/ui-primitives/toggle-group.tscl'
@import uiToggleItem from '@clarusjs/ui-primitives/toggle-item.tscl'

<ui-toggle [(pressed)]="bold" aria-label="Bold">B</ui-toggle>

<ui-toggle-group label="Alignment" [(value)]="align">
  <ui-toggle-item value="left">Left</ui-toggle-item>
  <ui-toggle-item value="center">Center</ui-toggle-item>
</ui-toggle-group>
```

- **`toggle`**: **`[(pressed)]`** binds it. Give one with only an icon an `aria-label`.
- **`toggle-group`**: **`label`** names it; **`type="single"`** (the default) keeps one pressed once chosen, bound with **`[(value)]`**; **`type="multiple"`** lets each toggle on its own, bound with **`[(values)]`**.
- **`toggle-item`**: **`value`** is what it adds to the group's value; **`disabled`**. Items have no script: they read the group from [context](/guide/context).
- **Keyboard:** a group is one Tab stop; ← → (and Home, End) move between its items, Space or Enter presses one. Inside a [toolbar](/components/toolbar), use single toggles: the toolbar is the one stop.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
