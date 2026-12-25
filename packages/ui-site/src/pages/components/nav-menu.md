---
title: "Navigation menu"
group: "Menu"
order: 25
description: "Site navigation with dropdown panels: links stay links, panels open on click or hover, an indicator follows the open one."
---

# Navigation menu

<p class="td-lead">Site navigation with dropdown panels: links stay links, panels open on click or hover, an indicator follows the open one.</p>

<div class="demo-frame"><nav-menu-demo /></div>

## When to use

<when-to-use name="nav-menu" />

## Usage

The parts come from `@clarusjs/ui-primitives`; the look is `nav-menu.css`, imported once. `<nav-menu>` is a `<nav>` with a list: put links (`<a>`) and triggers in its items, each `<nav-menu-trigger>` next to its `<nav-menu-panel>`.

- **No menu roles:** its links stay links and its triggers buttons, as WAI-ARIA's disclosure navigation pattern has it, so Tab goes through them all and screen readers announce a navigation, not an application menu.
- **The panels are popovers** opened by their trigger: a click, Escape, a click outside and one panel at a time come from the browser, and the panels' links work without JavaScript. Every panel opens in the same place, under the whole bar and as wide as it.
- **The island adds hover:** a panel opens after the pointer rests on its trigger (`openDelay`, 150 ms), at once when moving from one open panel to another, and closes after the pointer leaves the bar and the panel (`closeDelay`, 300 ms). A line under the open trigger moves from one trigger to the next.

<<< ../../registry/nav-menu-demo.tscl

## Examples

### Click only

`openOn="click"` turns hover off: a panel opens only when its trigger is clicked (or pressed with Enter or Space), as in WAI-ARIA's disclosure navigation example, and stays open when the pointer leaves the bar. Escape, a click outside and opening another panel still close it.

<div class="demo-frame"><nav-menu-click-demo /></div>

<<< ../../registry/nav-menu-click-demo.tscl

## API

<component-api name="nav-menu" />

## Keyboard

<key-table name="nav-menu" />

## Source

Copy it into `src/components/ui/` as `nav-menu.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `nav-menu.tw.css`, imported where Tailwind runs.

<source-flavor name="nav-menu">

<<< ../../registry/nav-menu.css

<<< ../../registry/nav-menu.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `nav-menu`, `nav-list`, `nav-trigger`, `nav-panel` and `nav-indicator`. Once its script runs, the nav has `data-state="open"` while a panel is open (`"closed"` otherwise; none before then, or without JavaScript, where a native panel opens on its own); the indicator reads `--ui-nav-indicator-x` and `--ui-nav-indicator-width`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="nav-menu" />
