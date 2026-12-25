---
title: "Field"
group: "Form"
order: 17
description: "A label, an input, a description and an error, wired together."
---

# Field

<p class="td-lead">A label, an input, a description and an error, wired together.</p>

<div class="demo-frame"><field-demo /></div>

## When to use

<when-to-use name="field" />

## Usage

<<< ../../registry/field-demo.tscl

## Examples

### With a description

A line under the label saying what goes in, linked to the input. For help with markup (a link), fill the `description` slot instead of `[description]`; it is linked the same way.

<div class="demo-frame"><field-description-demo /></div>

<<< ../../registry/field-description-demo.tscl

### Errors

`[show]` shows the error at once, after a submit say; without it, once the field has been left.

<div class="demo-frame"><field-error-demo /></div>

<<< ../../registry/field-error-demo.tscl

### Prefix and suffix

With `field.tscl` from `@clarusjs/ui-primitives` (this page's component is an island, which can't pass slot content on), fill the `prefix` or `suffix` slot for a currency sign, a unit or a button: it sits beside the input, joined to it, and a click on text there focuses the input. A sign the label already says can be `aria-hidden`.

<div class="demo-frame"><field-adorned-demo /></div>

<<< ../../registry/field-adorned-demo.tscl

### Several lines

`control="textarea"` makes the input a `<textarea>`, with the same label, description and error; `[rows]` sets its height.

<div class="demo-frame"><field-textarea-demo /></div>

<<< ../../registry/field-textarea-demo.tscl

### Keeping the error's line

An error that appears when a field is left pushes everything under it down a line, and a button under it moves away from the pointer between the press and the release: the click is lost. Add `data-reserve-error` to the field, or to the form around it, to keep a line for each error, so showing it moves nothing. A message longer than the line ends in "…" on screen, and is still read out in full.

<div class="demo-frame"><field-reserve-demo /></div>

<<< ../../registry/field-reserve-demo.tscl

### Types

Any input type: the keyboard on phones follows it (email, tel, number, date, url).

<div class="demo-frame"><field-types-demo /></div>

<<< ../../registry/field-types-demo.tscl

## API

<component-api name="field" />

## Source

Copy it into `src/components/ui/` as `field.tscl`. Its `<style global>` is the same as `@clarusjs/ui`'s rules for this part, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `field.tw.tscl` copied as `field.tscl` with `field.tw.css` beside it.

<source-flavor name="field">

<<< ../../registry/field.tscl

<<< ../../registry/field.tw.tscl

<<< ../../registry/field.tw.css

</source-flavor>

## Styling

- **On the root:** this wrapper is an island around `field.tscl` from `@clarusjs/ui-primitives`, and attributes on its tag don't reach that part yet (a framework limit). For `class`, `style`, `id`, `aria-*` or `data-*` on it, put them on a wrapping element of your own, or use `field.tscl` from `@clarusjs/ui-primitives` directly: its root takes them, and these styles apply the same.
- **Selectors:** `data-part` names `field`, `select`, `label`, `control`, `description`, `error`, `option`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="field" />
