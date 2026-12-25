---
title: "Table"
group: "Data"
order: 12
description: "A native table that scrolls sideways on small screens."
---

# Table

<p class="td-lead">A native table that scrolls sideways on small screens.</p>

<div class="demo-frame"><table-demo /></div>

## When to use

<when-to-use name="table" />

## Usage

<<< ../../registry/table-demo.tscl

## Examples

### Plans compared

Each feature is a row header (`scope="row"`), so a screen reader names it with every cell; ✓ and – carry the words Included and Not included too.

<div class="demo-frame"><table-plans-demo /></div>

<<< ../../registry/table-plans-demo.tscl

### Invoices

Status as a badge with a word, not only a colour; amounts right-aligned in tabular figures; the total in a `<tfoot>` row.

<div class="demo-frame"><table-invoices-demo /></div>

<<< ../../registry/table-invoices-demo.tscl

## API

<component-api name="table" />

## Source

Copy it into `src/components/ui/` as `table.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="table">

<<< ../../registry/table.tscl

<<< ../../registry/table.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Inner pieces:** `parts` takes an object of attributes (`class`, `style`, `data-*`) for each of `table`, spread on that piece: `[parts]="{ table: { class: 'my-table' } }"`.
- **Selectors:** `data-part` names `table-scroll`, `table`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="table" />
