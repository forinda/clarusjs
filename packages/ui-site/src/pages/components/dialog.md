---
title: "Dialog"
group: "Overlay"
order: 18
description: "A modal dialog on native <dialog>: focus kept in it, Escape and a click outside close it."
---

# Dialog

<p class="td-lead">A modal dialog on native <code>&lt;dialog&gt;</code>: focus kept in it, Escape and a click outside close it.</p>

<div class="demo-frame"><dialog-demo /></div>

## When to use

<when-to-use name="dialog" />

## Usage

The parts come from `@clarusjs/ui-primitives`; the look is `dialog.css`, imported once.

<<< ../../registry/dialog-demo.tscl

## Examples

### Backdrop

`data-backdrop` on the dialog: `light`, `dark`, `blur` or `none` (the default dims the page by 45%). Set `--ui-backdrop-opacity` and `--ui-backdrop-blur` on `:root` for a site-wide default.

<div class="demo-frame"><dialog-backdrop-demo /></div>

<<< ../../registry/dialog-backdrop-demo.tscl

### Rename

A form in the dialog with `method="dialog"`: sending it closes the dialog, so Rename needs no code to close it. Cancel, Escape and a click outside close it too, and the field starts from the file's name the next time it opens.

<div class="demo-frame"><dialog-rename-demo /></div>

<<< ../../registry/dialog-rename-demo.tscl

### Invite

The address is checked when the form is sent. Until it's one not invited yet, `preventDefault()` keeps the dialog open, the error shows and focus goes back to the field.

<div class="demo-frame"><dialog-invite-demo /></div>

<<< ../../registry/dialog-invite-demo.tscl

## API

<component-api name="dialog" />

## Keyboard

<key-table name="dialog" />

## Source

Copy it into `src/components/ui/` as `dialog.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `dialog.tw.css`, imported where Tailwind runs.

<source-flavor name="dialog">

<<< ../../registry/dialog.css

<<< ../../registry/dialog.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `trigger`, `close`, `dialog`, `title`; `data-backdrop` (`light`, `dark`, `blur`, `none`) picks the backdrop.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="dialog" />
