---
title: "Collapsible"
group: "Panel"
order: 31
description: "Content that opens and closes under a trigger, on native details."
---

# Collapsible

<p class="td-lead">Content that opens and closes under a trigger, on native details.</p>

<div class="demo-frame"><collapsible-demo /></div>

## When to use

<when-to-use name="collapsible" />

## Usage

<<< ../../registry/collapsible-demo.tscl

## Examples

### FAQ

Each question opens on its own, the first open to start with (`[open]`). It's native `<details>`, so no JavaScript, and find-in-page opens the one that matches.

<div class="demo-frame"><collapsible-faq-demo /></div>

<<< ../../registry/collapsible-faq-demo.tscl

### Order summary

A checkout's summary folded on a small screen, with the total in the trigger so it shows without opening.

<div class="demo-frame"><collapsible-summary-demo /></div>

<<< ../../registry/collapsible-summary-demo.tscl

## API

<component-api name="collapsible" />

## Keyboard

<key-table name="collapsible" />

## Source

Copy it into `src/components/ui/` as `collapsible.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="collapsible">

<<< ../../registry/collapsible.tscl

<<< ../../registry/collapsible.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `collapsible`, `collapsible-trigger`, `collapsible-content`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="collapsible" />
