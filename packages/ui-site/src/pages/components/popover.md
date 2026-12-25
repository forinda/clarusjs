---
title: "Popover"
group: "Overlay"
order: 19
description: "A panel anchored to its trigger, on the popover attribute."
---

# Popover

<p class="td-lead">A panel anchored to its trigger, on the popover attribute.</p>

<div class="demo-frame"><popover-demo /></div>

## When to use

<when-to-use name="popover" />

## Usage

The parts come from `@clarusjs/ui-primitives`; the look is `popover.css`, imported once.

<<< ../../registry/popover-demo.tscl

## Examples

### Filters

Checkboxes in a popover filter the list beside it as they're ticked. The trigger counts the filters set, so it shows what's hidden while the popover is closed.

<div class="demo-frame"><popover-filters-demo /></div>

<<< ../../registry/popover-filters-demo.tscl

### Share

The link to copy, a button that copies it (and says so) and one that opens an email with it. Focusing the field selects the link, for copying by hand where the clipboard isn't allowed.

<div class="demo-frame"><popover-share-demo /></div>

<<< ../../registry/popover-share-demo.tscl

## API

<component-api name="popover" />

## Keyboard

<key-table name="popover" />

## Source

Copy it into `src/components/ui/` as `popover.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `popover.tw.css`, imported where Tailwind runs.

<source-flavor name="popover">

<<< ../../registry/popover.css

<<< ../../registry/popover.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `trigger`, `close`, `popover`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="popover" />
