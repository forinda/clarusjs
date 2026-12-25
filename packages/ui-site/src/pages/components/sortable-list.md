---
title: "Sortable list"
group: "Misc"
order: 41
description: "Reorder a list by dragging or with the keyboard, each step announced; the order bound with [(value)]."
---

# Sortable list

<p class="td-lead">Reorder a list by dragging or with the keyboard, each step announced; the order bound with [(value)].</p>

<div class="demo-frame"><sortable-list-demo /></div>

## When to use

<when-to-use name="sortable-list" />

## Usage

The part comes from `@clarusjs/ui-primitives`; the look is `sortable-list.css`, imported once. Bind the order with `[(value)]`, a list of values; `[labels]` gives each its text (the value itself otherwise), and `label` names the list.

- **Drag and drop underneath:** pointer, touch and keyboard as in [Drag and drop](/components/drag-drop): Space picks a row up, ↑ and ↓ move it, Space drops it, Escape puts it back, each step announced.
- **Rows slide** to their new places (FLIP), except for visitors who ask for less motion.

<<< ../../registry/sortable-list-demo.tscl

## Examples

### Rank the features

A survey question where the order is the answer: drag a row, or pick it up with Space and move it with the arrows. The top pick is said back.

<div class="demo-frame"><sortable-list-priorities-demo /></div>

<<< ../../registry/sortable-list-priorities-demo.tscl

### Up next

A queue you reorder: what plays next follows the list.

<div class="demo-frame"><sortable-list-playlist-demo /></div>

<<< ../../registry/sortable-list-playlist-demo.tscl

## API

<component-api name="sortable-list" />

## Keyboard

<key-table name="sortable-list" />

## Source

Copy it into `src/components/ui/` as `sortable-list.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `sortable-list.tw.css`, imported where Tailwind runs.

<source-flavor name="sortable-list">

<<< ../../registry/sortable-list.css

<<< ../../registry/sortable-list.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `sortable-list`, `sortable-items` and `sortable-item`; the drag-drop attributes (`data-grabbed`, `data-over`, `data-drop-before`) mark a drag.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="sortable-list" />
