---
title: "Chip input"
group: "Form"
order: 25
description: "A field where each value typed becomes a chip: tags, email addresses."
---

# Chip input

<p class="td-lead">A field where each value typed becomes a chip: tags, email addresses.</p>

<div class="demo-frame"><chip-input-demo /></div>

## When to use

<when-to-use name="chip-input" />

## Usage

The part comes from `@clarusjs/ui-primitives`; the look is `chip-input.css`, imported once. Enter or a comma adds what's typed (a pasted list too), Backspace in the empty field removes the last chip, and each chip's × removes it. Bind the list with `[(values)]`; with `[name]`, a hidden input per value sends them with a form. `(change)` comes first, with `$info.cancel()` to refuse a value (a malformed email address, say). For values picked from a list instead, use the [combobox](/components/combobox) with `[multiple]`.

<<< ../../registry/chip-input-demo.tscl

## Examples

### Recipients

Each address becomes a chip. One that isn't an email address is refused in `(change)` with `$info.cancel()`, and the reason shows under the field. Send needs at least one recipient.

<div class="demo-frame"><chip-input-recipients-demo /></div>

<<< ../../registry/chip-input-recipients-demo.tscl

### Filter by tags

The tags filter a list: the posts shown carry every tag in the field, and removing a chip (Backspace in the empty field, or its ×) widens the list again.

<div class="demo-frame"><chip-input-filter-demo /></div>

<<< ../../registry/chip-input-filter-demo.tscl

## API

<component-api name="chip-input" />

## Keyboard

<key-table name="chip-input" />

## Source

Copy it into `src/components/ui/` as `chip-input.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `chip-input.tw.css`, imported where Tailwind runs.

<source-flavor name="chip-input">

<<< ../../registry/chip-input.css

<<< ../../registry/chip-input.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `chip-input`, `label`, `control`, `chip`, `input`, `hint`, and the field rules it shares: `field`, `select`, `description`, `error`, `option`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="chip-input" />
