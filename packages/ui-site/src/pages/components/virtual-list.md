---
title: "Virtual list"
group: "Data"
order: 30
description: "A list of thousands of rows that renders only those in view, with rows of any height and the keyboard moving through all of them."
---

# Virtual list

<p class="td-lead">A list of thousands of rows that renders only those in view, with rows of any height and the keyboard moving through all of them.</p>

<div class="demo-frame"><virtual-list-demo /></div>

## When to use

<when-to-use name="virtual-list" />

## Usage

`virtualList(viewport, options)` from `@clarusjs/ui-primitives/virtual-list.js` (not the package's index, to keep that small) is a behaviour for `[use]` on the scrolling box. It works out which rows are in view and tells you, through `onRange`, as a range: `start` and `end`, and the space `before` and `after` them in px. You render that slice with `@for`, and pad the list by the space, so the scrollbar stays the whole list's.

- **Rows carry `data-index`,** their index in the whole list. They're measured as they render, so rows of different heights work: `size` is only the guess for rows not yet seen.
- **The keyboard:** make rows focusable (`tabindex="-1"`) and the box a Tab stop (`tabindex="0"`, `role="region"` and a name). ↑ ↓, PageUp, PageDown, Home and End move focus by row, through the whole list, scrolling the next one into view. A focused row scrolled away hands focus to the box, and the next arrow carries on from that row.
- **Screen readers** hear each row's place in the whole list from `aria-posinset` and `aria-setsize`.
- **Find in the page** only finds the rows that are rendered. For a list of a few hundred rows, render them all with CSS's `content-visibility: auto` instead: the browser skips laying out rows out of view, and find, focus and scrolling stay native.
- **On the server** it renders the first rows (your `range`'s starting value), so the page has content before the island attaches.

<<< ../../registry/virtual-list-demo.tscl

## Examples

### Address book

5,000 people from A to Z: a letter heads the first name under it, and only the rows in view exist.

<div class="demo-frame"><virtual-list-contacts-demo /></div>

<<< ../../registry/virtual-list-contacts-demo.tscl

### Build log

20,000 lines of a build: errors and warnings say so in words as well as colour; End goes to the last line.

<div class="demo-frame"><virtual-list-log-demo /></div>

<<< ../../registry/virtual-list-log-demo.tscl

## Options

| Option | What it does |
|---|---|
| `count()` | how many rows; a signal read here updates the range when it changes |
| `onRange({ start, end, before, after })` | the rows to render, and the px before and after them |
| `size` | a row's height until it's measured, in px (default 40) |
| `overscan` | rows rendered past each edge (default 4) |

With `@transition` around the `@for`, rows scrolled in or out don't animate: `virtualList()` sets `data-cl-still` on the viewport while it changes the range, so they come and go at once. Rows the list itself adds or removes still animate.

## Keyboard

<key-table name="virtual-list" />

## Source

Copy it into `src/components/ui/` as `virtual-list.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `virtual-list.tw.css`, imported where Tailwind runs.

<source-flavor name="virtual-list">

<<< ../../registry/virtual-list.css

<<< ../../registry/virtual-list.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` you write on the box and the rows stay; the behaviour only reads `data-index` and scrolls the box.
- **Selectors:** `data-part` names the box `virtual-list`; rows are `[data-index]`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="virtual-list" />
