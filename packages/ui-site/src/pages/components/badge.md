---
title: "Badge"
group: "Misc"
order: 6
description: "A short label, in four variants."
---

# Badge

<p class="td-lead">A short label, in four variants.</p>

<div class="demo-frame"><badge-demo /></div>

## When to use

<when-to-use name="badge" />

## Usage

<<< ../../registry/badge-demo.tscl

## Examples

### Variants

Six variants: a status in a word.

<div class="demo-frame"><badge-variants-demo /></div>

<<< ../../registry/badge-variants-demo.tscl

### With icons

An icon before the word makes a status scan faster; the word still says it.

<div class="demo-frame"><badge-icons-demo /></div>

<<< ../../registry/badge-icons-demo.tscl

### Counts

A count in a button: its name says what's counted, for screen readers; past 99, 99+.

<div class="demo-frame"><badge-counts-demo /></div>

<<< ../../registry/badge-counts-demo.tscl

## API

<component-api name="badge" />

## Source

Copy it into `src/components/ui/` as `badge.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="badge">

<<< ../../registry/badge.tscl

<<< ../../registry/badge.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `badge`; state attributes `data-variant`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="badge" />
