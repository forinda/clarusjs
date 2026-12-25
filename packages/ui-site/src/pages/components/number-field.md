---
title: "Number field"
group: "Form"
order: 26
description: "A number input with − and + buttons, min, max and step, keys to jump, and an optional formatted reading."
---

# Number field

<p class="td-lead">A number input with − and + buttons, min, max and step, keys to jump, and an optional formatted reading.</p>

<div class="demo-frame"><number-field-demo /></div>

## When to use

<when-to-use name="number-field" />

## Usage

The part comes from `@clarusjs/ui-primitives`; the look is `number-field.css`, imported once. The field is the browser's own `<input type="number">`: typing, ↑ and ↓, `min`/`max`/`step` validation and the form value work before any JavaScript. The island adds − and +, PageUp and PageDown (ten steps), Home and End (to `min` and `max`), and, with `[wheel]`, the mouse wheel while the field has focus. Every step lands on the step grid, counted from `min`, and stays between `min` and `max`; a button that would cross one is disabled. Bind the number with `[(value)]`: it's `null` when the field is empty.

`[format]` takes `Intl.NumberFormat` options and shows the value in that form under the field, which screen readers hear as the field's value too (`aria-valuetext`). Give `[locale]` with it: the server and the browser then write the same text (`'en'` otherwise).

<<< ../../registry/number-field-demo.tscl

## Keyboard

<key-table name="number-field" />

The − and + buttons are left out of the Tab order, as the WAI-ARIA spinbutton pattern does: the keys above do the same from the field.

## Examples

### Basket

Each quantity is kept between 0 and what's in stock (`[min]`, `[max]`); the line totals and the total follow, and an emptied field counts as none.

<div class="demo-frame"><number-field-cart-demo /></div>

<<< ../../registry/number-field-cart-demo.tscl

### Price range

From and To bound each other (`[max]` of one is the other's value) and narrow the list; either can be left empty.

<div class="demo-frame"><number-field-range-demo /></div>

<<< ../../registry/number-field-range-demo.tscl

## API

<component-api name="number-field" />

## Source

Copy it into `src/components/ui/` as `number-field.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `number-field.tw.css`, imported where Tailwind runs.

<source-flavor name="number-field">

<<< ../../registry/number-field.css

<<< ../../registry/number-field.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `number-field`, `label`, `group`, `decrement`, `input`, `increment` and `value`, and the field rules it shares: `field`, `select`, `control`, `description`, `error`, `option`. The root has `data-disabled`, and `data-filled` when there's a value.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="number-field" />
