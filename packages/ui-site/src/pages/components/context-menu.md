---
title: "Context menu"
group: "Menu"
order: 23
description: "The menu for what's under the pointer: right-click, Shift+F10 or a long press, placed where you asked for it."
---

# Context menu

<p class="td-lead">The menu for what's under the pointer: right-click, Shift+F10 or a long press, placed where you asked for it.</p>

<div class="demo-frame"><context-menu-demo /></div>

## When to use

<when-to-use name="context-menu" />

## Usage

The parts come from `@clarusjs/ui-primitives`; the look is `context-menu.css`, imported once. `<context-menu>` holds its content and a [menu](/components/menu)'s own `<menu-list>` and `<menu-item>`s:

- **It opens** where you right-click; from the keyboard, Shift+F10 or the ContextMenu key open it under the focused element; on touch, a long press (`longPress`, 500 ms; most browsers send their own event for it, and iOS Safari doesn't). Inside the menu the browser's own context menu still works.
- **It's a menu:** a popover, so Escape and a click outside close it; the arrow keys, Home, End and typeahead move through the items; it closes before `(select)` sends the chosen item's value (`$info.cancel()` reopens it on the item). Focus goes back where it was.
- **Make the content focusable** (`tabindex="0"`, and a name that says a menu is there) so keyboard users can reach it.

In the demo each item acts on the file: Open says so, Star marks it (the item then reads Unstar), and Delete takes it away, with Undo to bring it back.

<<< ../../registry/context-menu-demo.tscl

## Examples

### A menu per row

Each message in the list has its own menu (right-click, Shift+F10 or the context-menu key): Mark read and Archive act on that one, and an archived message leaves the list.

<div class="demo-frame"><context-menu-rows-demo /></div>

<<< ../../registry/context-menu-rows-demo.tscl

### Board

A board's own menu adds a note, or clears the board; Clear is disabled while it's empty.

<div class="demo-frame"><context-menu-board-demo /></div>

<<< ../../registry/context-menu-board-demo.tscl

## API

<component-api name="context-menu" />

## Keyboard

<key-table name="context-menu" />

## Source

Copy it into `src/components/ui/` as `context-menu.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `context-menu.tw.css`, imported where Tailwind runs.

<source-flavor name="context-menu">

<<< ../../registry/context-menu.css

<<< ../../registry/context-menu.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `context-menu`, and the menu rules it shares: `menu`, `menu-list`, `menu-item`, `menu-checkbox-item`, `menu-radio-group`, `menu-radio-item`, `menu-item-indicator` (a check or a dot while checked, unless the `indicator` slot has an icon), `menu-shortcut`, `menu-group`, `menu-label`, `menu-separator`, `menu-sub`, `menu-sub-trigger` and `menu-sub-icon` (› unless the `chevron` slot has one); state attributes `aria-checked` and `data-state` (`checked`, `unchecked`) on checkbox and radio items, `data-state` (`open`, `closed`) on a submenu trigger, `aria-disabled` on an item.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="context-menu" />
