---
title: "Pagination"
group: "Data"
order: 30
description: "Links to the pages of a long list, shortened with ellipses."
---

# Pagination

<p class="td-lead">Links to the pages of a long list, shortened with ellipses.</p>

<div class="demo-frame"><pagination-demo /></div>

## When to use

<when-to-use name="pagination" />

## Usage

Plain links, no JavaScript: `href` is a pattern with `{page}` (`/posts?page={page}`), and your server renders the page asked for, with `page` and `pages` from your data. This page is static, so the demo's links stay on it (`#page-2`).

<<< ../../registry/pagination-demo.tscl

## Examples

### Search results

What's shown, of how many, above the list, and the pages under it. On a site each link asks the server for its page (`?page=3`).

<div class="demo-frame"><pagination-results-demo /></div>

<<< ../../registry/pagination-results-demo.tscl

### Under a table

The table's pages, with a `label` naming them, so a page with two lists has two navigations a screen reader tells apart.

<div class="demo-frame"><pagination-orders-demo /></div>

<<< ../../registry/pagination-orders-demo.tscl

## API

<component-api name="pagination" />

## Source

Copy it into `src/components/ui/` as `pagination.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="pagination">

<<< ../../registry/pagination.tscl

<<< ../../registry/pagination.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `pagination`, `pagination-list`, `pagination-prev`, `pagination-ellipsis`, `pagination-current`, `pagination-link`, `pagination-next`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="pagination" />
