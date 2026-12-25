---
title: "Radio group"
group: "Form"
order: 16
description: "Native radios in a fieldset: one choice from a few."
---

# Radio group

<p class="td-lead">Native radios in a fieldset: one choice from a few.</p>

<div class="demo-frame"><radio-group-demo /></div>

## When to use

<when-to-use name="radio-group" />

## Usage

<<< ../../registry/radio-group-demo.tscl

## Examples

### A disabled option

An option that can't be chosen today, still listed so people know it exists.

<div class="demo-frame"><radio-group-disabled-demo /></div>

<<< ../../registry/radio-group-disabled-demo.tscl

## API

<component-api name="radio-group" />

## Keyboard

<key-table name="radio-group" />

## Source

Copy it into `src/components/ui/` as `radio-group.tscl`. Its `<style global>` is the same as `@clarusjs/ui`'s rules for this part, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `radio-group.tw.tscl` copied as `radio-group.tscl` with `radio-group.tw.css` beside it.

<source-flavor name="radio-group">

<<< ../../registry/radio-group.tscl

<<< ../../registry/radio-group.tw.tscl

<<< ../../registry/radio-group.tw.css

</source-flavor>

## Styling

- **On the root:** this wrapper is an island around `radio-group.tscl` from `@clarusjs/ui-primitives`, and attributes on its tag don't reach that part yet (a framework limit). For `class`, `style`, `id`, `aria-*` or `data-*` on it, put them on a wrapping element of your own, or use `radio-group.tscl` from `@clarusjs/ui-primitives` directly: its root takes them, and these styles apply the same.
- **Selectors:** `data-part` names `radio-group`, `legend`, `radio`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="radio-group" />
