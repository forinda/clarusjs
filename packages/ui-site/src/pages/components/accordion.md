---
title: "Accordion"
group: "Panel"
order: 13
description: "Questions that open one at a time, on native details."
---

# Accordion

<p class="td-lead">Questions that open one at a time, on native details.</p>

<div class="demo-frame"><accordion-demo /></div>

## When to use

<when-to-use name="accordion" />

## Usage

<<< ../../registry/accordion-demo.tscl

## Examples

### Keys between headers, icons, a disabled item

Alone, the accordion ships no JavaScript: Tab moves between headers. Wrap the items in `accordion` from `@clarusjs/ui-primitives` (a small island you opt into) and ↑ ↓ move between them (wrapping; `[loop]="false"` stops at the ends), Home and End go to the first and last; `orientation="horizontal"` uses → ← instead. `disabled` keeps an item shut and out of the way. The `icon` slot takes the place of the browser's marker: put your chevron in it, and it turns when the item opens.

<div class="demo-frame"><accordion-keys-demo /></div>

<<< ../../registry/accordion-keys-demo.tscl

## API

<component-api name="accordion" />

## Keyboard

<key-table name="accordion" />

## Source

Copy it into `src/components/ui/` as `accordion.tscl`. Its `<style global>` is the same as `@clarusjs/ui`'s rules for this part, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `accordion.tw.tscl` copied as `accordion.tscl` with `accordion.tw.css` beside it.

<source-flavor name="accordion">

<<< ../../registry/accordion.tscl

<<< ../../registry/accordion.tw.tscl

<<< ../../registry/accordion.tw.css

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `trigger`, `close`, `accordion-item`, `panel`, `accordion-icon` (the icon slot's), and `accordion` (the optional root, with `data-orientation`); `data-disabled` on a disabled item.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="accordion" />
