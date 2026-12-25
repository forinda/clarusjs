---
title: "Tabs"
group: "Panel"
order: 22
description: "Tabs over panels you write: arrow keys, Home and End, ARIA from the server."
---

# Tabs

<p class="td-lead">Tabs over panels you write: arrow keys, Home and End, ARIA from the server.</p>

<div class="demo-frame"><tabs-demo /></div>

## When to use

<when-to-use name="tabs" />

## Usage

The parts come from `@clarusjs/ui-primitives`; the look is `tabs.css`, imported once.

<<< ../../registry/tabs-demo.tscl

## Examples

### Account settings

A form in each tab. A tab with changes not saved gets a dot in its name, so they aren't lost track of when switching away; Save is on only once something changed.

<div class="demo-frame"><tabs-settings-demo /></div>

<<< ../../registry/tabs-settings-demo.tscl

### Billing period

Monthly or yearly: each tab lists the plans at that price, and the line under the tabs follows the one picked through `[(value)]`.

<div class="demo-frame"><tabs-billing-demo /></div>

<<< ../../registry/tabs-billing-demo.tscl

## API

<component-api name="tabs" />

## Keyboard

<key-table name="tabs" />

## Source

Copy it into `src/components/ui/` as `tabs.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `tabs.tw.css`, imported where Tailwind runs.

<source-flavor name="tabs">

<<< ../../registry/tabs.css

<<< ../../registry/tabs.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `tabs`, `list`, `tab`, `panel`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="tabs" />
