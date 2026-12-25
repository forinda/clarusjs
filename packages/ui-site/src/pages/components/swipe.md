---
title: "Swipe"
group: "Misc"
order: 42
description: "Swipe gestures: reveal a row's actions, dismiss a toast, drag a sheet closed; each a shortcut for a button."
---

# Swipe

<p class="td-lead">Swipe gestures: reveal a row's actions, dismiss a toast, drag a sheet closed; each a shortcut for a button.</p>

<div class="demo-frame"><swipe-demo /></div>

## When to use

<when-to-use name="swipe" />

## Usage

`swipe(el, options)` from `@clarusjs/ui-primitives/swipe.js` (not the package's index, to keep that small) is a behaviour for `[use]`: `el` follows the pointer or a finger along one axis, and let go far enough (40% of its size) or fast, `onSwipe(direction)` runs. Then it slides back to its place: `onSwipe` decides where it ends up (removed, closed, or marked open for your CSS).

- **A shortcut, never the only way** (WCAG 2.5.1): whatever a swipe does, a button or a key does too. In the demo, a row's Archive button is reachable with Tab, and focusing it slides the row aside.
- **Scrolling still works:** a sideways swipe leaves the page scrolling up and down (`touch-action`), and a press on a button, link or field stays a click.
- **Toasts** in a [toast region](/components/toast) are dismissed by a swipe sideways, besides their close button and Escape.
- **Sheets:** `swipeToClose(dialog)` closes a [sheet](/components/sheet) dragged toward its side.

<<< ../../registry/swipe-demo.tscl

## Examples

### Notifications

Swiped left, a notification offers Dismiss; Tab reaches each Dismiss too, and the row slides aside for it.

<div class="demo-frame"><swipe-notifications-demo /></div>

<<< ../../registry/swipe-notifications-demo.tscl

### Today's tasks

Two actions behind each task: Snooze moves it to tomorrow, Done takes it off.

<div class="demo-frame"><swipe-tasks-demo /></div>

<<< ../../registry/swipe-tasks-demo.tscl

## Options

| Option | What it does |
|---|---|
| `onSwipe(direction)` | swiped: `'left'`, `'right'`, `'up'` or `'down'` |
| `axis` | `'x'` (default) or `'y'` |
| `directions` | the ways it moves (default both ways along the axis) |
| `threshold` | how far counts, as a share of its size (default 0.4) |

## Source

Copy it into `src/components/ui/` as `swipe.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `swipe.tw.css`, imported where Tailwind runs.

<source-flavor name="swipe">

<<< ../../registry/swipe.css

<<< ../../registry/swipe.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` you write on the element stay; the behaviour adds only its `data-*` state and an inline `transform` while it moves.
- **Selectors:** a swipeable element has `data-swipe` (its axis), and `data-swiping` while it moves; in a bottom or top sheet (`dialog[data-side][data-swipe='y']`), its `sheet-handle` part takes the touch drag and the rest scrolls.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="swipe" />
