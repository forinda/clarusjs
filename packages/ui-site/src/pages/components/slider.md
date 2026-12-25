---
title: "Slider"
group: "Form"
order: 28
description: "A native range input, styled."
---

# Slider

<p class="td-lead">A native range input, styled.</p>

<div class="demo-frame"><slider-demo /></div>

## When to use

<when-to-use name="slider" />

## Usage

<<< ../../registry/slider-demo.tscl

## Examples

### Showing its value

An `<output>` beside the label, kept in step as it moves.

<div class="demo-frame"><slider-value-demo /></div>

<<< ../../registry/slider-value-demo.tscl

### Steps and disabled

`step` with tick marks from a `<datalist>` (`list`), and a disabled one.

<div class="demo-frame"><slider-steps-demo /></div>

<<< ../../registry/slider-steps-demo.tscl

## API

<component-api name="slider" />

## Keyboard

<key-table name="slider" />

## Source

Copy it into `src/components/ui/` as `slider.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="slider">

<<< ../../registry/slider.tscl

<<< ../../registry/slider.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `slider`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="slider" />
