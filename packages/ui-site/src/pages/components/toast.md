---
title: "Toast"
group: "Messages"
order: 39
description: "Short messages any island can send, announced politely, gone after a few seconds."
---

# Toast

<p class="td-lead">Short messages any island can send, announced politely, gone after a few seconds.</p>

<div class="demo-frame"><toast-demo /></div>

## When to use

<when-to-use name="toast" />

## Usage

The parts come from `@clarusjs/ui-primitives`; the look is `toast.css`, imported once.

<<< ../../registry/toast-demo.tscl


## Examples

### Loading, then done

A toast that loads (`type: 'loading'`: its icon turns, and it stays) becomes how it went, where it is: `updateToast(id, …)` changes its message, type and action, and `toast.promise()` does that for a promise.

<div class="demo-frame"><toast-loading-demo /></div>

<<< ../../registry/toast-loading-demo.tscl

## API

<component-api name="toast" />

## Keyboard

<key-table name="toast" />

## Source

Copy it into `src/components/ui/` as `toast.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `toast.tw.css`, imported where Tailwind runs.

<source-flavor name="toast">

<<< ../../registry/toast.css

<<< ../../registry/toast.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `toast-region`, `toast-list`, `toast`, `toast-message`, `toast-action`, `toast-close`, `toast-icon`, `toast-kind`. Its copy of the swipe rules also carries the sheet's: in a bottom or top sheet, `sheet-handle` takes the touch drag.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="toast" />
