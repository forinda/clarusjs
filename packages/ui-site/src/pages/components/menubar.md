---
title: "Menubar"
group: "Menu"
order: 24
description: "A row of menus (File, Edit, View): the arrow keys and the pointer move from one open menu to the next."
---

# Menubar

<p class="td-lead">A row of menus (File, Edit, View): the arrow keys and the pointer move from one open menu to the next.</p>

<div class="demo-frame"><menubar-demo /></div>

## When to use

<when-to-use name="menubar" />

## Usage

The parts come from `@clarusjs/ui-primitives`; the look is `menubar.css`, imported once. `<menubar>` holds [menus](/components/menu), each with its trigger, list and items, and follows WAI-ARIA's menubar pattern:

- **Its triggers are one Tab stop.** ← and → move between them, ↓ opens the focused one (Enter and Space too).
- **Inside an open menu,** ← and → close it and open the next one; while one is open, hovering another trigger opens that one instead.
- **Each menu keeps its own** keys, typeahead and `(select)`; Escape or a click outside closes it.
- **Give each trigger `role="menuitem"`**: it lands on the trigger's button, as a menubar's items are menu items.

In the demo the menus act on the document: File makes a new one or saves it, Edit undoes and redoes, View zooms. An item with nothing to do is `disabled` (Redo until something's undone); the arrows pass it by.

<<< ../../registry/menubar-demo.tscl

## Examples

### Sort and show

A notes app's menubar: Sort and Show act on the list under it, and each menu marks the choice in force with `role="menuitemradio"` and `aria-checked`.

<div class="demo-frame"><menubar-notes-demo /></div>

<<< ../../registry/menubar-notes-demo.tscl

### Format and align

Bold and Italic are checkbox items (`role="menuitemcheckbox"`, bound with `[(checked)]`), the alignment a radio group: picking one keeps the menu open, and the paragraph follows.

<div class="demo-frame"><menubar-format-demo /></div>

<<< ../../registry/menubar-format-demo.tscl

## API

<component-api name="menubar" />

## Keyboard

<key-table name="menubar" />

## Source

Copy it into `src/components/ui/` as `menubar.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `menubar.tw.css`, imported where Tailwind runs.

<source-flavor name="menubar">

<<< ../../registry/menubar.css

<<< ../../registry/menubar.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `menubar`, and the menu and button rules it shares: `trigger`, `close`, `menu`, `menu-list`, `menu-item`, `menu-checkbox-item`, `menu-radio-group`, `menu-radio-item`, `menu-item-indicator` (a check or a dot while checked, unless the `indicator` slot has an icon), `menu-shortcut`, `menu-group`, `menu-label`, `menu-separator`, `menu-sub`, `menu-sub-trigger` and `menu-sub-icon` (› unless the `chevron` slot has one); state attributes `aria-checked` and `data-state` (`checked`, `unchecked`) on checkbox and radio items, `data-state` (`open`, `closed`) on a submenu trigger, `aria-disabled` on an item.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="menubar" />
