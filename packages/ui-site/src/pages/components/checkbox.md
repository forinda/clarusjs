---
title: "Checkbox"
group: "Form"
order: 14
description: "A native checkbox with its label."
---

# Checkbox

<p class="td-lead">A native checkbox with its label.</p>

<div class="demo-frame"><checkbox-demo /></div>

## When to use

<when-to-use name="checkbox" />

## Usage

<<< ../../registry/checkbox-demo.tscl

## Examples

### States

Unchecked, checked, and disabled either way.

<div class="demo-frame"><checkbox-states-demo /></div>

<<< ../../registry/checkbox-states-demo.tscl

### Your own icon

The `indicator` slot takes an icon of yours: the box is drawn plain and the icon sits on it while checked (or mixed). Empty, the browser's own box shows. The wrapper can't pass the slot on yet (forinda/clarusjs#1263), so this uses `checkbox.tscl` from `@clarusjs/ui-primitives`, which the same styles cover.

<div class="demo-frame"><checkbox-icon-demo /></div>

<<< ../../registry/checkbox-icon-demo.tscl

## API

<component-api name="checkbox" />

## Keyboard

<key-table name="checkbox" />

## Source

Copy it into `src/components/ui/` as `checkbox.tscl`. Its `<style global>` is the same as `@clarusjs/ui`'s rules for this part, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `checkbox.tw.tscl` copied as `checkbox.tscl` with `checkbox.tw.css` beside it.

<source-flavor name="checkbox">

<<< ../../registry/checkbox.tscl

<<< ../../registry/checkbox.tw.tscl

<<< ../../registry/checkbox.tw.css

</source-flavor>

## Styling

- **On the root:** this wrapper is an island around `checkbox.tscl` from `@clarusjs/ui-primitives`, and attributes on its tag don't reach that part yet (a framework limit). For `class`, `style`, `id`, `aria-*` or `data-*` on it, put them on a wrapping element of your own, or use `checkbox.tscl` from `@clarusjs/ui-primitives` directly: its root takes them, and these styles apply the same.
- **Selectors:** `data-part` names `switch`, `checkbox`, `checkbox-indicator` (the `indicator` slot's box; empty, it takes no room); state attribute `data-state` (`checked`, `unchecked`, `indeterminate`).
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="checkbox" />
