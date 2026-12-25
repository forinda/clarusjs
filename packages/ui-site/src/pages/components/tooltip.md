---
title: "Tooltip"
group: "Overlay"
order: 20
description: "A short hint on hover and focus."
---

# Tooltip

<p class="td-lead">A short hint on hover and focus.</p>

<div class="demo-frame"><tooltip-demo /></div>

## When to use

<when-to-use name="tooltip" />

## Usage

The parts come from `@clarusjs/ui-primitives`; the look is `tooltip.css`, imported once.

<<< ../../registry/tooltip-demo.tscl

## Examples

### Toolbar

Icon buttons named by their `aria-label`, each tooltip adding its shortcut. Inside `data-tooltip-group`, once one tooltip has shown, moving to the next shows it at once.

<div class="demo-frame"><tooltip-toolbar-demo /></div>

<<< ../../registry/tooltip-toolbar-demo.tscl

### Cut-off names

Names too long for their space end in an ellipsis; each link's tooltip gives the whole name, on hover and on focus. On a link, `tooltipTrigger()` does what `<tooltip-trigger>` does on a button.

<div class="demo-frame"><tooltip-truncated-demo /></div>

<<< ../../registry/tooltip-truncated-demo.tscl

## API

<component-api name="tooltip" />

## Keyboard

<key-table name="tooltip" />

## Source

Copy it into `src/components/ui/` as `tooltip.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `tooltip.tw.css`, imported where Tailwind runs.

<source-flavor name="tooltip">

<<< ../../registry/tooltip.css

<<< ../../registry/tooltip.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `trigger`, `close`, `tooltip`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="tooltip" />
