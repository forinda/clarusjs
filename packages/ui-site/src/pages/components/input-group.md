---
title: "Input group"
group: "Form"
order: 34
description: "A field with text or icons before and after it."
---

# Input group

<p class="td-lead">A field with text or icons before and after it.</p>

<div class="demo-frame"><input-group-demo /></div>

## When to use

<when-to-use name="input-group" />

## Usage

<<< ../../registry/input-group-demo.tscl

## Examples

### Price

The currency and period around the field: only the number is typed, and the unit can't be lost. A hint under it says what the price leaves out.

<div class="demo-frame"><input-group-price-demo /></div>

<<< ../../registry/input-group-price-demo.tscl

### Username and address

The @ and the domain shown, not typed, in the filled look.

<div class="demo-frame"><input-group-handle-demo /></div>

<<< ../../registry/input-group-handle-demo.tscl

## API

<component-api name="input-group" />

## Source

Copy it into `src/components/ui/` as `input-group.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="input-group">

<<< ../../registry/input-group.tscl

<<< ../../registry/input-group.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `input-group`, `input-group-start`, `input-group-end`; state attribute `data-variant` (`filled`, `borderless`, `underlined`).
- **One focus ring:** the group rings while its input has focus, and the input draws none (`data-focus-box` on the root: ui.css leaves the ring of an input or textarea inside such a box to the box). A button in the group rings itself, and the group doesn't. Mark your own box `data-focus-box` for the same.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="input-group" />
