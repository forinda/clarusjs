---
title: "Toolbar"
group: "Menu"
order: 22
description: "A row of buttons, toggles and links that is one Tab stop, with the arrow keys moving between them."
---

# Toolbar

<p class="td-lead">A row of buttons, toggles and links that is one Tab stop, with the arrow keys moving between them.</p>

<div class="demo-frame"><toolbar-demo /></div>

## When to use

<when-to-use name="toolbar" />

## Usage

The parts come from `@clarusjs/ui-primitives`; the look is `toolbar.css`, imported once. It's `role="toolbar"`, named by `label`, and one Tab stop: the arrow keys move between its buttons, links, checkboxes and radios (left and right, or up and down with `orientation="vertical"`), Home and End jump to the ends, and Tab leaves it. A control marked `aria-disabled="true"` stays in the arrows' path, so it can be found and its tooltip read; one with `disabled` is skipped. The keys follow the WAI-ARIA toolbar pattern and flip in right-to-left text. `<toolbar-separator>` draws a line between groups of controls.

- **Text fields and selects keep their own arrow keys** (to move the caret or change the value), and their own Tab stop.
- **Use single toggles** (`<toggle>`) inside a toolbar rather than a `<toggle-group>`: a group is a Tab stop of its own, and the toolbar should be the one.

<<< ../../registry/toolbar-demo.tscl

## Examples

### Player controls

One Tab stop for the toolbar and ← → between its buttons. Play and Mute are toggles (`aria-pressed`); the skips keep the position within the track.

<div class="demo-frame"><toolbar-player-demo /></div>

<<< ../../registry/toolbar-player-demo.tscl

### Bulk actions

The toolbar over a list says how many messages are picked, and Mark read and Archive stay disabled until some are.

<div class="demo-frame"><toolbar-bulk-demo /></div>

<<< ../../registry/toolbar-bulk-demo.tscl

## API

<component-api name="toolbar" />

## Keyboard

<key-table name="toolbar" />

## Source

Copy it into `src/components/ui/` as `toolbar.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `toolbar.tw.css`, imported where Tailwind runs.

<source-flavor name="toolbar">

<<< ../../registry/toolbar.css

<<< ../../registry/toolbar.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `toolbar` and `toolbar-separator`, and the toggle rules it shares: `toggle`, `toggle-item`, `toggle-group`. The toolbar has `data-orientation`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="toolbar" />
