---
title: "Tree view"
group: "Data"
order: 35
description: "A file tree or nested navigation: arrows open, close and move through it, a letter jumps, and Enter picks."
---

# Tree view

<p class="td-lead">A file tree or nested navigation: arrows open, close and move through it, a letter jumps, and Enter picks.</p>

<div class="demo-frame"><tree-demo /></div>

## When to use

<when-to-use name="tree" />

## Usage

`tree(el, options)` from `@clarusjs/ui-primitives/tree.js` (not the package's index, to keep that small) is a behaviour for `[use]` on a `role="tree"`. The markup is yours, rendered on the server: items are `role="treeitem"`, a parent's children sit in a `role="group"` inside it, and `aria-expanded` says whether it's open.

- **Each item's first child is its row,** `data-part="tree-label"`: the part that's ringed in focus, tinted when selected, and shows a parent's chevron. The group comes after it.
- **The keyboard** (WAI-ARIA's tree pattern): ↓ ↑ move through the items in view, Home and End go to the first and last, → opens a closed item or goes to its first child, ← closes an open one or goes to its parent (both mirrored right to left), and a letter goes to the next item starting with it. The tree is one Tab stop: the selected item, or the first.
- **Picking:** with `onSelect`, Enter, Space or a click selects an item (`aria-selected`) and calls it with the item. A click on a parent also opens or closes it. Without `onSelect`, nothing is selected, and Enter or Space opens or closes a parent.
- **Levels:** the behaviour sets each item's `aria-level` and hides the groups of closed items when it starts. Without JavaScript every group shows, so the whole tree can be read and its links followed. Items a `@for` adds later need `aria-level`, and `hidden` on a closed item's group, from your markup.
- **For navigation,** follow the item's link from `onSelect` (`location.assign(item.dataset.href)`): focus is on the item, not on a link inside it.

<<< ../../registry/tree-demo.tscl

## Examples

### Move to a folder

Pick a folder with Enter or a click (`onSelect`), and Move says where the file goes. Folders open with → and close with ←.

<div class="demo-frame"><tree-move-demo /></div>

<<< ../../registry/tree-move-demo.tscl

### Help centre

Topics in a tree beside the article picked, as in a docs sidebar: topics open and close, articles show in the pane.

<div class="demo-frame"><tree-help-demo /></div>

<<< ../../registry/tree-help-demo.tscl

## Options

| Option | What it does |
|---|---|
| `onSelect(item)` | Enter, Space or a click selects an item (`aria-selected`, `false` on the others) and calls this with it |
| `onToggle(item, open)` | a parent opened or closed, by a key or a click |

## Keyboard

<key-table name="tree" />

## Source

Copy it into `src/components/ui/` as `tree.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `tree.tw.css`, imported where Tailwind runs.

<source-flavor name="tree">

<<< ../../registry/tree.css

<<< ../../registry/tree.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` you write on the tree, items and rows stay; the behaviour sets `aria-level`, `aria-expanded`, `aria-selected`, `tabindex` and a group's `hidden`.
- **Selectors:** `data-part` names the tree `tree` and each row `tree-label`; items are `[role="treeitem"]`, with `[aria-expanded]` on parents and `[aria-selected='true']` on the picked one.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="tree" />
