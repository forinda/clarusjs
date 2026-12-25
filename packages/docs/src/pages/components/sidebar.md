---
title: "Sidebar"
group: "Components"
order: 20
description: "The app's navigation beside the page: inline and collapsible (remembered) on a wide screen, a popover on a phone. No script of its own."
---

# Sidebar

<p class="td-lead">The app's navigation beside the page. On a wide screen it sits inline and its trigger collapses it, remembered across visits; on a phone it's a popover the trigger opens.</p>

**Styled:** [Sidebar on ui.clarusjs.com](https://ui.clarusjs.com/components/sidebar), ready to copy, in plain CSS or Tailwind.

<part-sidebar />

```tscl
@import uiSidebar from '@clarusjs/ui-primitives/sidebar.tscl'
@import uiSidebarTrigger from '@clarusjs/ui-primitives/sidebar-trigger.tscl'

<ui-sidebar id="app-nav" label="Main">
  <a href="/" aria-current="page">Overview</a>
  <a href="/settings">Settings</a>
</ui-sidebar>
<ui-sidebar-trigger target="app-nav">Menu</ui-sidebar-trigger>
```

- **`id`** is what the trigger's **`target`** names; **`label`** names the navigation for screen readers; **`collapsed`** starts it collapsed on a wide screen.
- **No flash on load:** put `SIDEBAR_SCRIPT` from `@clarusjs/ui-primitives` in your page's `<head>` (an inline script from [`transformHead`](/reference/vite-plugin)), so a collapsed sidebar stays collapsed before paint. `toggleSidebar(id)` collapses or expands it from code.
- **On a phone** (below 768px) the sidebar is a popover and the trigger its `popovertarget`: a click outside and Escape close it, and the browser puts it next to the button in the Tab order. `aria-expanded` on the trigger follows both.
- **`sidebar`** ships nothing; **`sidebar-trigger`** is a small island.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
