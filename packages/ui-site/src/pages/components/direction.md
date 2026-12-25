---
title: "Direction"
group: "Misc"
order: 43
description: "Right to left with one attribute: dir=\"rtl\" swaps the arrow keys, lines popovers up from the right and mirrors the styles."
---

# Direction

<p class="td-lead">Right to left with one attribute: dir="rtl" swaps the arrow keys, lines popovers up from the right and mirrors the styles.</p>

<div class="demo-frame"><direction-demo /></div>

## When to use

<when-to-use name="direction" />

## Usage

The direction provider is HTML's own: the nearest `dir` attribute. Put `dir="rtl"` on `<html>` for a right-to-left site, or on one part of a page, and everything below it follows. It needs no JavaScript and no context to pass down.

- **Keys:** in a [toolbar](/components/toolbar), [tabs](/components/tabs), a [toggle group](/components/toggle), a [menubar](/components/menubar), [date and time fields](/components/date-field), [drag and drop](/components/drag-drop) and the [virtual grid](/components/virtual-grid), → moves toward the line's end: left, right to left.
- **Placement:** a popover or menu aligned to its trigger's start lines up with the trigger's right edge (CSS's `position-area: … span-x-end`, and `position()` for the JavaScript fallback).
- **Styles:** `@clarusjs/ui` uses logical properties (`margin-inline-start`, `border-inline-end`, `inset-inline`), so joined toggles, the switch's thumb, toasts and the sidebar mirror. A sheet's `data-side="left"` stays on the left: it names a side of the screen.
- **Swipes** keep their physical directions (`'left'`, `'right'`): a finger moves the same way whatever the language.

<<< ../../registry/direction-demo.tscl

For behaviours of your own, `direction.ts` has the two checks the parts use.

## Source

Copy it into `src/components/ui/` as `direction.ts`.

<<< ../../registry/direction.ts

## Styling

- **On the root:** it has no markup of its own: `dir` goes on your `<html>` or any element, with your `class` and `style`.
- **Selectors:** prefer logical properties, which need none. For a rule only right to left, `[dir='rtl'] .x`: `:dir(rtl)` is the better selector, but CSS minifiers (Lightning CSS, Vite's default for builds) can rewrite it to a list of right-to-left languages, which a page in English with `dir="rtl"` doesn't match.
- **Your rules win:** no CSS ships with it.

## Needs

<needs name="direction" />
