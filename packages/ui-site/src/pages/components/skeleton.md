---
title: "Skeleton"
group: "Misc"
order: 9
description: "A pulsing placeholder while content loads."
---

# Skeleton

<p class="td-lead">A pulsing placeholder while content loads.</p>

<div class="demo-frame"><skeleton-demo /></div>

## When to use

<when-to-use name="skeleton" />

## Usage

<<< ../../registry/skeleton-demo.tscl

## API

<component-api name="skeleton" />

## Source

Copy it into `src/components/ui/` as `skeleton.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="skeleton">

<<< ../../registry/skeleton.tscl

<<< ../../registry/skeleton.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `skeleton`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="skeleton" />
