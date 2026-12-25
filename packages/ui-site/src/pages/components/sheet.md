---
title: "Sheet"
group: "Overlay"
order: 36
description: "A dialog against one side of the screen, for navigation, filters or a form."
---

# Sheet

<p class="td-lead">A dialog against one side of the screen, for navigation, filters or a form.</p>

<div class="demo-frame"><sheet-demo /></div>

## When to use

<when-to-use name="sheet" />

## Usage

The parts come from `@clarusjs/ui-primitives`; the look is `sheet.css`, imported once. Without JavaScript it opens and closes (Escape, a click outside, its close button); `swipeToClose(dialog)` from `@clarusjs/ui-primitives/swipe.js` adds dragging it toward its side to close it, as the demo does (see [Swipe](/components/swipe)).

<<< ../../registry/sheet-demo.tscl

## Examples

### Backdrop

The same `data-backdrop` as a dialog: here `blur`.

<div class="demo-frame"><sheet-backdrop-demo /></div>

<<< ../../registry/sheet-backdrop-demo.tscl

### Drawer

`data-side="bottom"` with a handle on top: any element marked `data-part="sheet-handle"` (a bar here; put an icon in it if you like). `swipeToClose` closes it when dragged down.

<div class="demo-frame"><sheet-drawer-demo /></div>

<<< ../../registry/sheet-drawer-demo.tscl

## API

<component-api name="sheet" />

## Keyboard

<key-table name="sheet" />

## Source

Copy it into `src/components/ui/` as `sheet.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `sheet.tw.css`, imported where Tailwind runs.

<source-flavor name="sheet">

<<< ../../registry/sheet.css

<<< ../../registry/sheet.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `trigger`, `close`, `dialog`, `title`, `sheet-handle` (a drawer's handle, your own element); `data-backdrop` (`light`, `dark`, `blur`, `none`) picks the backdrop.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="sheet" />
