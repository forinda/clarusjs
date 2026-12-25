---
title: "Virtual grid"
group: "Data"
order: 31
description: "A spreadsheet of 10,000 rows and 26 columns that renders only the cells in view, moved through with the keyboard like a grid."
---

# Virtual grid

<p class="td-lead">A spreadsheet of 10,000 rows and 26 columns that renders only the cells in view, moved through with the keyboard like a grid.</p>

<div class="demo-frame"><virtual-grid-demo /></div>

## When to use

<when-to-use name="virtual-grid" />

## Usage

`virtualGrid(viewport, options)` from `@clarusjs/ui-primitives/virtual-grid.js` (not the package's index, to keep that small) is the two-way [virtual list](/components/virtual-list): a behaviour for `[use]` on the scrolling box that tells you, through `onRange`, which rows and which columns are in view, with the space before and after each. You render those with two `@for`s and pad by the space, so both scrollbars stay the whole grid's.

- **Sizes:** rows have one height (`rowSize`, the same as your CSS's), columns one width or each their own (`colSize: [140, 96, …]`). Rows of different heights are the virtual list's.
- **The keyboard is WAI-ARIA's grid:** the grid is one Tab stop (`tabindex="0"`), and focus on it goes to the current cell. ← → ↑ ↓ move by cell, Home and End to the row's ends, Ctrl+Home and Ctrl+End to the grid's corners, PageUp and PageDown by a screen of rows, scrolling the next cell into view.
- **Cells carry `data-row` and `data-col`,** their place in the whole grid, and `tabindex="-1"`. Screen readers hear it from `aria-rowindex`, `aria-colindex`, `aria-rowcount` and `aria-colcount`.
- **A sticky header row:** give its height as `stickyTop`, so a cell scrolled into view isn't left under it.

<<< ../../registry/virtual-grid-demo.tscl

## Examples

### Stock by warehouse

3,000 products in eight warehouses: the header stays as you scroll down.

<div class="demo-frame"><virtual-grid-stock-demo /></div>

<<< ../../registry/virtual-grid-stock-demo.tscl

### Exchange rates

A year of daily rates, one row a day: arrows and Ctrl+End move through all of it.

<div class="demo-frame"><virtual-grid-rates-demo /></div>

<<< ../../registry/virtual-grid-rates-demo.tscl

## Options

| Option | What it does |
|---|---|
| `rows()` | how many rows; a signal read here updates the range |
| `cols` | how many columns |
| `onRange({ rows, cols })` | each a `{ start, end, before, after }`: what to render and the px around it |
| `rowSize` | a row's height in px (default 36) |
| `colSize` | a column's width in px, or each column's (default 120) |
| `overscan` | rows and columns rendered past each edge (default 2) |
| `stickyTop` | the px a sticky header covers |

## Keyboard

<key-table name="virtual-grid" />

## Source

Copy it into `src/components/ui/` as `virtual-grid.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `virtual-grid.tw.css`, imported where Tailwind runs.

<source-flavor name="virtual-grid">

<<< ../../registry/virtual-grid.css

<<< ../../registry/virtual-grid.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` you write on the grid, its rows and cells stay; the behaviour only reads `data-row` and `data-col` and scrolls the box.
- **Selectors:** `data-part` names the box `virtual-grid` and the header's row group `grid-header`; rows are `[role='row']`, cells `[role='gridcell']` and `[role='columnheader']`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="virtual-grid" />
