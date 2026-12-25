---
title: "Virtual keyboard"
group: "Misc"
order: 44
description: "Keep sheets, dialogs, toasts and the field being typed in above the on-screen keyboard on phones."
---

# Virtual keyboard

<p class="td-lead">Keep sheets, dialogs, toasts and the field being typed in above the on-screen keyboard on phones.</p>

<div class="demo-frame"><virtual-keyboard-demo /></div>

## When to use

<when-to-use name="virtual-keyboard" />

## Usage

Start with the viewport meta tag. With `interactive-widget=resizes-content`, Chrome on Android shrinks the page for the keyboard, so fixed elements and `100dvh` move up on their own:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content" />
```

Safari on iOS ignores it: the keyboard covers whatever is fixed at the bottom. `keyboardInset()` from `@clarusjs/ui-primitives/virtual-keyboard.js` (not the package's index, to keep that small) measures the keyboard the same way everywhere, from the visual viewport:

- **`--ui-keyboard-inset`** on `<html>`: the px the keyboard covers at the bottom, 0 when it's closed. `@clarusjs/ui`'s styles read it: a [bottom sheet](/components/sheet) sits on top of the keyboard, a side sheet stops above it, a modal [dialog](/components/dialog) centres in the space left, and [toasts](/components/toast) rise with it.
- **`data-keyboard`** on `<html>` while it's open, for rules of your own (hide a bottom tab bar, say).
- **The focused field** is scrolled into view when the keyboard would cover it.
- **Pinch zoom** shrinks the visual viewport too; it isn't taken for a keyboard.

Call it once per page: in a layout's island, or as `[use]` on any element, as the demo does.

<<< ../../registry/virtual-keyboard-demo.tscl

## Examples

### Write a review

A review written in a bottom sheet: on a phone, Post stays above the keyboard, so it can be pressed without closing it.

<div class="demo-frame"><virtual-keyboard-review-demo /></div>

<<< ../../registry/virtual-keyboard-review-demo.tscl

### Find a stop

Search in a bottom sheet: the results under the field stay above the keyboard as you type.

<div class="demo-frame"><virtual-keyboard-search-demo /></div>

<<< ../../registry/virtual-keyboard-search-demo.tscl

## Source

There's nothing to copy for it: the rules that read `--ui-keyboard-inset` are part of `sheet.css`, `dialog.css` and `toast.css`, with a fallback of 0, so they change nothing until `keyboardInset()` runs.

## Styling

- **On the root:** it has no markup of its own; it sets `--ui-keyboard-inset` and `data-keyboard` on `<html>`, beside your `class` and `style`.
- **Selectors:** `:root[data-keyboard]` while the keyboard is open; `var(--ui-keyboard-inset, 0px)` wherever something sits at the bottom of the screen.
- **Your rules win:** every rule that reads it has zero specificity (`:where()`) and sits in `@layer components`.

## Needs

<needs name="virtual-keyboard" />
