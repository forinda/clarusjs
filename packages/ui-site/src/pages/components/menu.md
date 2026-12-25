---
title: "Menu"
group: "Menu"
order: 21
description: "A menu of actions: arrow keys, typeahead, Escape."
---

# Menu

<p class="td-lead">A menu of actions: arrow keys, typeahead, Escape.</p>

<div class="demo-frame"><menu-demo /></div>

## When to use

<when-to-use name="menu" />

## Usage

The parts come from `@clarusjs/ui-primitives`; the look is `menu.css`, imported once.

<<< ../../registry/menu-demo.tscl

## Examples

### Row actions

A menu per row, its `id` made from the row's, so each trigger and list is named apart. The trigger is an icon, so it carries an `aria-label` naming its row. What's chosen goes to `act()`: Duplicate puts a copy below the row, Star marks it (the item reads Unstar once it's starred), Delete takes it out. A copy's menu works as the others do: the list renders it in the browser, its parts reading the menu they're in.

<div class="demo-frame"><menu-rows-demo /></div>

<<< ../../registry/menu-rows-demo.tscl

### Account menu

The menu behind an avatar in an app's header. The trigger shows the person's name beside the avatar, so it's named by what it shows. Profile and Settings show their page; Sign out swaps the menu for a Sign in button, and focus moves to it.

<div class="demo-frame"><menu-account-demo /></div>

<<< ../../registry/menu-account-demo.tscl

### Checkbox and radio items, groups, a submenu, icons

An app's View menu. `menu-checkbox-item` is on or off (`[(checked)]`); `menu-radio-group` holds `menu-radio-item`s, one checked (`[(value)]`); both keep the menu open when chosen (`closeOnSelect` closes it). `menu-group` names its items with a visible label; `menu-separator` draws a line. `menu-sub` holds a `menu-sub-trigger` and its own `menu-list`: → or Enter opens it on its first item, ← or Escape closes it back on its trigger, and a pointer resting on the trigger opens it (`hoverDelay` on the menu, 200 ms). The arrows and typeahead pass labels, separators and a closed submenu's items by. Each choice shows in the file list beside it: the sidebar, the order, the zoom, and full screen where the browser allows it.

Every item has an `icon` slot before its text and a `shortcut`; the check, the dot and the submenu's chevron are drawn by `menu.css` until you fill their slots (`indicator`, `chevron`) with an icon of yours, as Zoom does here.

<div class="demo-frame"><menu-app-demo /></div>

<<< ../../registry/menu-app-demo.tscl

## API

<component-api name="menu" />

## Keyboard

<key-table name="menu" />

## Source

Copy it into `src/components/ui/` as `menu.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `menu.tw.css`, imported where Tailwind runs.

<source-flavor name="menu">

<<< ../../registry/menu.css

<<< ../../registry/menu.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own. A parent's `<style scoped>` rules reach only the menu's root, not the parts inside it: style those with a global rule, such as a `@scope (.my-menu)` block in a `<style global>` block on their `data-part` ([Parts of a compound component](https://clarusjs.com/guide/styles#parts-of-a-compound-component)).
- **Selectors:** `data-part` names `trigger`, `close`, `menu`, `menu-list`, `menu-item`, `menu-checkbox-item`, `menu-radio-group`, `menu-radio-item`, `menu-item-indicator` (a check or a dot while checked, unless the `indicator` slot has an icon), `menu-shortcut`, `menu-group`, `menu-label`, `menu-separator`, `menu-sub`, `menu-sub-trigger` and `menu-sub-icon` (› unless the `chevron` slot has one); state attributes `aria-checked` and `data-state` (`checked`, `unchecked`) on checkbox and radio items, `data-state` (`open`, `closed`) on a submenu trigger, `aria-disabled` on an item.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="menu" />
