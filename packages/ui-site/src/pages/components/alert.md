---
title: "Alert"
group: "Messages"
order: 7
description: "A message box with a title, plain or destructive."
---

# Alert

<p class="td-lead">A message box with a title, plain or destructive.</p>

<div class="demo-frame"><alert-demo /></div>

## When to use

<when-to-use name="alert" />

## Usage

<<< ../../registry/alert-demo.tscl

## Examples

### Variants

Four tones for four kinds of news.

<div class="demo-frame"><alert-variants-demo /></div>

<<< ../../registry/alert-variants-demo.tscl

### With icons and an action

An icon in the title for the eye, and what to do next under the text.

<div class="demo-frame"><alert-icons-demo /></div>

<<< ../../registry/alert-icons-demo.tscl

## API

<component-api name="alert" />

## Source

Copy it into `src/components/ui/` as `alert.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="alert">

<<< ../../registry/alert.tscl

<<< ../../registry/alert.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Inner pieces:** `parts` takes an object of attributes (`class`, `style`, `data-*`) for each of `title`, `description`, spread on that piece: `[parts]="{ title: { class: 'my-title' } }"`.
- **Selectors:** `data-part` names `alert`, `alert-title`, `alert-description`; state attributes `data-variant`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="alert" />
