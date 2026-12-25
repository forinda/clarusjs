---
title: "Navigation menu"
group: "Components"
order: 28
description: "Site navigation with dropdown panels: links stay links, triggers open popover panels under the bar, one at a time."
---

# Navigation menu

<p class="td-lead">Site navigation with dropdown panels, a mega menu. Its links stay links and its triggers buttons, with no menu roles, so Tab goes through them all.</p>

**Styled:** [Navigation menu on ui.clarusjs.com](https://ui.clarusjs.com/components/nav-menu), ready to copy, in plain CSS or Tailwind.

<part-nav-menu />

```tscl
@import uiNavMenu from '@clarusjs/ui-primitives/nav-menu.tscl'
@import uiNavMenuTrigger from '@clarusjs/ui-primitives/nav-menu-trigger.tscl'
@import uiNavMenuPanel from '@clarusjs/ui-primitives/nav-menu-panel.tscl'

<ui-nav-menu id="main" label="Main">
  <li>
    <ui-nav-menu-trigger target="products">Products</ui-nav-menu-trigger>
    <ui-nav-menu-panel id="products">…links…</ui-nav-menu-panel>
  </li>
  <li><a href="/pricing">Pricing</a></li>
</ui-nav-menu>
```

- **`nav-menu`**: **`id`** (the bar the panels are anchored to), **`label`** (each navigation on a page needs its own), **`openDelay`** and **`closeDelay`** in ms for hover.
- **`nav-menu-trigger`** opens the panel its **`target`** names (`popovertarget`); **`nav-menu-panel`** is that popover, under the whole bar and as wide as it.
- **Without JavaScript** a click opens a panel, Escape and a click outside close it, one panel is open at a time, and its links work: all the browser's. The island adds hover and an indicator under the open trigger.
- WAI-ARIA's disclosure navigation, not a menu: for a row of actions, use the [menubar](/components/menubar).

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
