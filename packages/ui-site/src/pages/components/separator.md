---
title: "Separator"
group: "Panel"
order: 8
description: "A line between content, horizontal or vertical."
---

# Separator

<p class="td-lead">A line between content, horizontal or vertical.</p>

<div class="demo-frame"><separator-demo /></div>

## When to use

<when-to-use name="separator" />

## Usage

<<< ../../registry/separator-demo.tscl

## API

<component-api name="separator" />

## Source

Copy it into `src/components/ui/` as `separator.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="separator">

<<< ../../registry/separator.tscl

<<< ../../registry/separator.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `separator`; state attributes `data-orientation`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="separator" />
