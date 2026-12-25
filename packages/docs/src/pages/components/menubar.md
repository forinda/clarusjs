---
title: "Menubar"
group: "Components"
order: 27
description: "A row of menus, WAI-ARIA's menubar: one Tab stop, arrows between triggers, down arrow opens one, hover switches while one is open."
---

# Menubar

<p class="td-lead">A row of <a href="/components/menu">menus</a> (File, Edit, View), as in a desktop app. Each menu keeps its own keys, typeahead and <code>(select)</code>.</p>

**Styled:** [Menubar on ui.clarusjs.com](https://ui.clarusjs.com/components/menubar), ready to copy, in plain CSS or Tailwind.

<part-menubar />

```tscl
@import uiMenubar from '@clarusjs/ui-primitives/menubar.tscl'
@import uiMenu from '@clarusjs/ui-primitives/menu.tscl'
@import uiMenuTrigger from '@clarusjs/ui-primitives/menu-trigger.tscl'
@import uiMenuList from '@clarusjs/ui-primitives/menu-list.tscl'
@import uiMenuItem from '@clarusjs/ui-primitives/menu-item.tscl'

<ui-menubar label="Editor">
  <ui-menu id="file" (select)="run($event)">
    <ui-menu-trigger role="menuitem">File</ui-menu-trigger>
    <ui-menu-list>…</ui-menu-list>
  </ui-menu>
</ui-menubar>
```

- **`label`** names the menubar. Give each trigger **`role="menuitem"`**, as a menubar's items are.
- **Keyboard:** ← → move between the triggers (one Tab stop); ↓ opens the focused one; inside an open menu, ← → close it and open the next. While one is open, hovering another trigger opens that one.
- For a site's navigation, with links that stay links, use the [navigation menu](/components/nav-menu) instead: a menubar is for actions.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
