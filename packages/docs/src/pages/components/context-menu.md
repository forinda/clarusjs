---
title: "Context menu"
group: "Components"
order: 26
description: "The menu for what's inside it, opened where you right-click, by Shift+F10 or the ContextMenu key, or a long press."
---

# Context menu

<p class="td-lead">The menu for what's inside it, opened where you right-click. Shift+F10 or the ContextMenu key open it under the focused element, and a long press does on touch.</p>

**Styled:** [Context menu on ui.clarusjs.com](https://ui.clarusjs.com/components/context-menu), ready to copy, in plain CSS or Tailwind.

<part-context-menu />

```tscl
@import uiContextMenu from '@clarusjs/ui-primitives/context-menu.tscl'
@import uiMenuList from '@clarusjs/ui-primitives/menu-list.tscl'
@import uiMenuItem from '@clarusjs/ui-primitives/menu-item.tscl'

<ui-context-menu id="file" (select)="run($event)">
  <div tabindex="0">report.pdf</div>
  <ui-menu-list>
    <ui-menu-item value="open">Open</ui-menu-item>
    <ui-menu-item value="delete">Delete</ui-menu-item>
  </ui-menu-list>
</ui-context-menu>
```

- **`id`** names its list (`<id>-list`) and items; **`longPress`** is how long a touch press opens it, in ms (0: never).
- It holds its content and a `menu-list` of the [menu](/components/menu)'s own items, with their keys, typeahead, groups and submenus. **`(select)`** sends the chosen item's value after the menu closes and focus goes back; `$info.cancel()` reopens it on the item.
- **Make the content focusable** (`tabindex="0"`) so the keyboard can reach it, and say in its label that it has a menu.
- The list is a popover, so Escape and a click outside close it.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
