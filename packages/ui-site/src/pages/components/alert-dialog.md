---
title: "Alert dialog"
group: "Overlay"
order: 37
description: "A dialog that asks before something can't be undone."
---

# Alert dialog

<p class="td-lead">A dialog that asks before something can't be undone.</p>

<div class="demo-frame"><alert-dialog-demo /></div>

## When to use

<when-to-use name="alert-dialog" />

## Usage

<<< ../../registry/alert-dialog-demo.tscl

## Examples

### Discard changes

Leaving a reply with changes not saved: the alert asks first, and Keep editing, the safe answer, comes first. Discard only shows once something changed.

<div class="demo-frame"><alert-dialog-discard-demo /></div>

<<< ../../registry/alert-dialog-discard-demo.tscl

### Remove a member

One alert for the whole list: the row's Remove says who, and the alert names them, so the wrong person isn't removed.

<div class="demo-frame"><alert-dialog-member-demo /></div>

<<< ../../registry/alert-dialog-member-demo.tscl

## API

<component-api name="alert-dialog" />

## Keyboard

<key-table name="alert-dialog" />

## Source

Copy it into `src/components/ui/` as `alert-dialog.tscl`. Or the Tailwind version (switch below): the same look in Tailwind utilities, `alert-dialog.tw.tscl` copied as `alert-dialog.tscl` with `alert-dialog.tw.css` beside it.

<source-flavor name="alert-dialog">

<<< ../../registry/alert-dialog.tscl

<<< ../../registry/alert-dialog.tw.tscl

<<< ../../registry/alert-dialog.tw.css

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `alert-dialog-description`, `alert-dialog-actions`; `backdrop` (`light`, `dark`, `blur`, `none`) sets `data-backdrop` on its dialog.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="alert-dialog" />
