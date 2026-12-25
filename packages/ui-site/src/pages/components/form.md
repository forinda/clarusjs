---
title: "Form"
group: "Form"
order: 18
description: "A form on clarusjs/forms: errors on their fields and in a summary, a pending submit, server errors placed on fields, reset."
---

# Form

<p class="td-lead">A form on clarusjs/forms: errors on their fields and in a summary, a pending submit, server errors placed on fields, reset.</p>

<div class="demo-frame"><form-demo /></div>

## When to use

<when-to-use name="form" />

## Usage

The engine is `form()` from `clarusjs/forms`, on the `<form>` with `[engine]`. It checks the fields (their native rules, and a schema if you give one), focuses the first error on submit, and calls your `submit` with the values once everything is valid. What this page adds is the look and the pieces around it:

- **Fields** are [Field](/components/field)s: each shows its message from `f.error(path)` when `f.shown(path)` says so. With a summary, `show: 'submit'` suits best: errors appear together on submit, then follow the typing. (Shown on leaving a field, the default, a message that appears as the submit button is pressed can push the button from under the pointer.)
- **Validation is the engine's:** it sets `novalidate` on the `<form>` when it connects and shows the messages on the fields. Before then (and without JavaScript) the browser checks the fields itself.
- **The summary,** `<form-errors>` from `@clarusjs/ui-primitives`, lists the errors after a failed submit, each a link to its field, and is an alert, so it's read out as it appears. Give it `f.errors`, and `ids` where a field's id isn't its path. No JavaScript of its own.
- **Pending:** `f.submitting` is true while `submit` runs: the button says "Saving…" and can't be pressed twice.
- **Server errors:** `submit` returns `{ errors: { path: message } }` and they land on their fields, in the summary too, until that field changes. `f.setErrors()` does the same from elsewhere.
- **Reset:** `f.reset()` puts the starting values back and clears the errors; `f.reset(values)` after a save makes those the new start. `f.dirty` says whether anything changed, for the Reset button and "unsaved changes" notes.
- **A status line** (`role="status"`) says it was saved, without moving focus.

<<< ../../registry/form-demo.tscl

## Examples

### Create an account

The password's rule is said before it's broken; on submit, the errors are listed and each lands on its field.

<div class="demo-frame"><form-signup-demo /></div>

<<< ../../registry/form-signup-demo.tscl

### Contact form

Three fields, the message in a textarea, and what happens next said once it's sent.

<div class="demo-frame"><form-contact-demo /></div>

<<< ../../registry/form-contact-demo.tscl

## API

<component-api name="form" />

## Source

Copy it into `src/components/ui/` as `form.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `form.tw.css`, imported where Tailwind runs.

<source-flavor name="form">

<<< ../../registry/form.css

<<< ../../registry/form.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `form-errors` (`hidden` while there are none) and `form-errors-title`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="form" />
