---
title: "Empty"
group: "Misc"
order: 32
description: "What to show when there is nothing yet, with a way to start."
---

# Empty

<p class="td-lead">What to show when there is nothing yet, with a way to start.</p>

<div class="demo-frame"><empty-demo /></div>

## When to use

<when-to-use name="empty" />

## Usage

<<< ../../registry/empty-demo.tscl

## API

<component-api name="empty" />

## Source

Copy it into `src/components/ui/` as `empty.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="empty">

<<< ../../registry/empty.tscl

<<< ../../registry/empty.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `empty`, `empty-icon`, `empty-title`, `empty-description`, `empty-action`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="empty" />
