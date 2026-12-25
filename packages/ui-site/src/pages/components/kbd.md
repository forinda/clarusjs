---
title: "Kbd"
group: "Misc"
order: 11
description: "A key to press, as in Ctrl K."
---

# Kbd

<p class="td-lead">A key to press, as in Ctrl K.</p>

<div class="demo-frame"><kbd-demo /></div>

## When to use

<when-to-use name="kbd" />

## Usage

<<< ../../registry/kbd-demo.tscl

## API

<component-api name="kbd" />

## Source

Copy it into `src/components/ui/` as `kbd.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="kbd">

<<< ../../registry/kbd.tscl

<<< ../../registry/kbd.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `kbd`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="kbd" />
