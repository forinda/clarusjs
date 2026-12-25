---
title: "Toolbar"
group: "Components"
order: 30
description: "A row of controls that's one Tab stop, arrows between its buttons and links; text fields keep their own keys."
---

# Toolbar

<p class="td-lead">A row of controls that's one Tab stop: the arrow keys move between its buttons, links, checkboxes and radios. Text fields and selects keep their own arrow keys and their own Tab stop.</p>

**Styled:** [Toolbar on ui.clarusjs.com](https://ui.clarusjs.com/components/toolbar), ready to copy, in plain CSS or Tailwind.

<part-toolbar />

```tscl
@import uiToolbar from '@clarusjs/ui-primitives/toolbar.tscl'
@import uiToolbarSeparator from '@clarusjs/ui-primitives/toolbar-separator.tscl'
@import uiToggle from '@clarusjs/ui-primitives/toggle.tscl'

<ui-toolbar label="Formatting">
  <ui-toggle aria-label="Bold" [(pressed)]="bold">B</ui-toggle>
  <ui-toolbar-separator />
  <button type="button">Undo</button>
</ui-toolbar>
```

- **`label`** names it; **`orientation`** (`horizontal`, the default, or `vertical`) picks the arrow keys; **`loop`** goes from the last control to the first and back.
- **Keyboard:** Tab enters and leaves; ← → (↑ ↓ when vertical) move, Home and End jump, flipped in right-to-left text.
- **`toolbar-separator`** draws a line between groups (**`orientation`**: its own direction). Put single [toggles](/components/toggle) in it rather than a group, since the toolbar is the one stop.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
