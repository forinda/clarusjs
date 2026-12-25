---
title: "Preview card"
group: "Overlay"
order: 30
description: "A card that opens while a link is hovered or focused: a preview of where it goes."
---

# Preview card

<p class="td-lead">A card that opens while a link is hovered or focused: a preview of where it goes.</p>

<div class="demo-frame"><preview-card-demo /></div>

## When to use

<when-to-use name="preview-card" />

## Usage

The parts come from `@clarusjs/ui-primitives`; the look is `preview-card.css`, imported once. `<preview-card-trigger>` is the link (`href`) and `<preview-card>` the card it previews, a hint popover placed beside the link by CSS anchor positioning (`side`, flipping when there's no room); it doesn't close other popovers.

- **When it opens:** after the pointer rests on the link for `openDelay` (600 ms), or at once when the link takes focus. It stays open while the pointer is on the card, and closes `closeDelay` (300 ms) after the pointer leaves both, on Escape, or when focus leaves.
- **Browsers with interest invokers** (`interestfor`, made for link previews) do this themselves, with the delays as CSS (`interest-delay`); elsewhere the trigger's small island does.
- **Supplementary:** the link works on its own, so put nothing in the card that someone needs and can't get by following it.

<<< ../../registry/preview-card-demo.tscl

## Examples

### Mentions

Resting on a name in a comment shows who they are and the time where they are, before you write back.

<div class="demo-frame"><preview-card-mention-demo /></div>

<<< ../../registry/preview-card-mention-demo.tscl

### Issue links

Release notes that link to issues: each card says what the issue was and that it's closed, without leaving the page.

<div class="demo-frame"><preview-card-issue-demo /></div>

<<< ../../registry/preview-card-issue-demo.tscl

## API

<component-api name="preview-card" />

## Keyboard

<key-table name="preview-card" />

## Source

Copy it into `src/components/ui/` as `preview-card.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `preview-card.tw.css`, imported where Tailwind runs.

<source-flavor name="preview-card">

<<< ../../registry/preview-card.css

<<< ../../registry/preview-card.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `preview-card` and `preview-card-trigger`; the card has `data-side`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="preview-card" />
