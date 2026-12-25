---
title: "Fieldset"
group: "Form"
order: 7
description: "Related fields in one labelled group, disabled together, marked when one of them is invalid."
---

# Fieldset

<p class="td-lead">Related fields in one labelled group, disabled together, marked when one of them is invalid.</p>

<div class="demo-frame"><fieldset-demo /></div>

## When to use

<when-to-use name="fieldset" />

## Usage

The part comes from `@clarusjs/ui-primitives`; the look is `fieldset.css`, imported once. It's the browser's own `<fieldset>` and `<legend>`, so screen readers name the group by its legend, and it ships no JavaScript:

- **`[disabled]`** disables every control inside it, as the browser does: none of them can be focused or changed, and a form leaves them out.
- **`[description]`** goes under the legend, and the group is described by it (`aria-describedby`); give the fieldset an `id` for that.
- **Validity rolls up in CSS.** Each [field](/components/field) marks itself `data-invalid`, so `[data-part='fieldset']:has([data-invalid])` is the group with an invalid field in it: the look here turns its border the error colour.

<<< ../../registry/fieldset-demo.tscl

## API

<component-api name="fieldset" />

## Source

Copy it into `src/components/ui/` as `fieldset.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `fieldset.tw.css`, imported where Tailwind runs.

<source-flavor name="fieldset">

<<< ../../registry/fieldset.css

<<< ../../registry/fieldset.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `fieldset`, `legend` and `description`, and the field rules it shares: `field`, `select`, `label`, `control`, `error`, `option`. The fieldset has `data-disabled` when disabled; `:has([data-invalid])` matches it with an invalid field inside.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="fieldset" />
