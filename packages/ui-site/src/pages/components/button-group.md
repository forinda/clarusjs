---
title: "Button group"
group: "Button"
order: 33
description: "Buttons that belong together, joined into one row."
---

# Button group

<p class="td-lead">Buttons that belong together, joined into one row.</p>

<div class="demo-frame"><button-group-demo /></div>

## When to use

<when-to-use name="button-group" />

## Usage

<<< ../../registry/button-group-demo.tscl

## Examples

### Calendar view

One button pressed at a time, said with `aria-pressed`; the heading follows.

<div class="demo-frame"><button-group-view-demo /></div>

<<< ../../registry/button-group-view-demo.tscl

### Zoom

Out, the current level (which resets it) and in; the ends are off at the limits.

<div class="demo-frame"><button-group-zoom-demo /></div>

<<< ../../registry/button-group-zoom-demo.tscl

## API

<component-api name="button-group" />

## Source

Copy it into `src/components/ui/` as `button-group.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="button-group">

<<< ../../registry/button-group.tscl

<<< ../../registry/button-group.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `button-group`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="button-group" />
