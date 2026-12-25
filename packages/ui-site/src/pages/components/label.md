---
title: "Label"
group: "Form"
order: 4
description: "A native label for a field."
---

# Label

<p class="td-lead">A native label for a field.</p>

<div class="demo-frame"><label-demo /></div>

## When to use

<when-to-use name="label" />

## Usage

<<< ../../registry/label-demo.tscl

## API

<component-api name="label" />

## Source

Copy it into `src/components/ui/` as `label.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="label">

<<< ../../registry/label.tscl

<<< ../../registry/label.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `form-label`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="label" />
