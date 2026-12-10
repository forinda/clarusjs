---
'@clarusjs/ui-primitives': minor
---

The rest of a menu (#1241), for `menu` and `context-menu` (and so the menubar): `menu-checkbox-item`
(`role="menuitemcheckbox"`, `[(checked)]`), `menu-radio-group` with `menu-radio-item`s (`role="menuitemradio"`, one
checked, `[(value)]`), both keeping the menu open unless `closeOnSelect`; `menu-group` (a group named by its visible
`menu-label`), `menu-label`, `menu-separator`; and submenus, `menu-sub` holding a `menu-sub-trigger` and its own
`menu-list` (placed beside it): → (← right to left) or Enter opens one on its first item, ← or Escape closes it back on
its trigger, a pointer resting on the trigger opens it (`hoverDelay` on the menu, 200 ms; no pointer safe area yet).
Arrows and typeahead pass separators, labels and a closed submenu's items by. Items take an `icon` slot and a
`shortcut`; checkbox and radio items an `indicator` slot, a submenu trigger a `chevron` slot. `data-state`
(`checked`/`unchecked`, `open`/`closed`). The menubar leaves ← → to a submenu that takes them.
