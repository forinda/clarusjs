---
title: "Breadcrumb"
group: "Menu"
order: 29
description: "Where a page sits in the site, as links back up."
---

# Breadcrumb

<p class="td-lead">Where a page sits in the site, as links back up.</p>

<div class="demo-frame"><breadcrumbDemo /></div>

## When to use

<whenToUse name="breadcrumb" />

## Usage

<<< ../../registry/breadcrumb-demo.tscl

## Examples

### Folder path

A file browser's trail: each folder above links back up, and the current one heads the list of what's in it. `label` names this trail apart from others on the page.

<div class="demo-frame"><breadcrumbFilesDemo /></div>

<<< ../../registry/breadcrumb-files-demo.tscl

### Product page

Where a product sits in the shop. Its last item, the product itself, is the current page (`aria-current`), not a link.

<div class="demo-frame"><breadcrumbShopDemo /></div>

<<< ../../registry/breadcrumb-shop-demo.tscl

## API

<componentApi name="breadcrumb" />

## Source

Copy it into `src/components/ui/` as `breadcrumb.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<sourceFlavor name="breadcrumb">

<<< ../../registry/breadcrumb.tscl

<<< ../../registry/breadcrumb.tw.tscl

</sourceFlavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `breadcrumb`, `breadcrumb-list`, `breadcrumb-item`, `breadcrumb-page`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="breadcrumb" />
