---
title: "Drag and drop"
group: "Misc"
order: 40
description: "Move items between zones with the pointer, touch or the keyboard, with each step announced: a kanban board."
---

# Drag and drop

<p class="td-lead">Move items between zones with the pointer, touch or the keyboard, with each step announced: a kanban board.</p>

<div class="demo-frame"><drag-drop-demo /></div>

## When to use

<when-to-use name="drag-drop" />

## Usage

`dragDrop(root, options)` from `@clarusjs/ui-primitives/drag-drop.js` (not the package's index, to keep that small) is a behaviour for `[use]`: inside `root`, items marked `data-drag` move between zones marked `data-drop`. It moves nothing itself: `onDrop` says where an item went (its zone before and after, and its index among the zone's other items), and your state, rendered with `@for`, puts it there.

- **Pointer and touch:** an item drags once the pointer moves 4 px; it follows the pointer, the zone under it gets `data-over` and the item it would land before `data-drop-before`. Escape cancels.
- **Keyboard:** make items focusable (`tabindex="0"`). Space or Enter picks one up, ↑ and ↓ move its place, ← and → move it to the previous or next zone, Space drops it, Escape puts it back.
- **Announced:** each step is spoken ("Picked up…", "Doing, position 2 of 3", "Dropped…"), through a status region it adds inside `root`, or your own `announce`. A zone's name is its `aria-label`.
- **Controls inside an item keep their own keys:** a field, button or link inside an item (a rank box, a delete button) gets its own Enter and Space; only the item itself picks up. A pointer pressed in a text field selects text, and never drags.
- **Pointer Events,** not the HTML drag-and-drop API, which has no touch or keyboard.

<<< ../../registry/drag-drop-demo.tscl

## Examples

### Shift rota

Drag a person onto a shift, or pick them up with Space; each shift says how many people it still needs.

<div class="demo-frame"><drag-drop-shifts-demo /></div>

<<< ../../registry/drag-drop-shifts-demo.tscl

### Sprint planning

Stories move from the backlog into the sprint; the points add up, and going past capacity says so in words.

<div class="demo-frame"><drag-drop-sprint-demo /></div>

<<< ../../registry/drag-drop-sprint-demo.tscl

## Options

| Option | What it does |
|---|---|
| `onDrop({ item, from, to, index })` | where an item went; move it in your state |
| `accept(item, zone)` | whether a zone takes an item (default: all) |
| `items`, `zones` | the selectors (default `[data-drag]`, `[data-drop]`) |
| `announce(message)` | says each step (default: a status region inside `root`) |

## Keyboard

<key-table name="drag-drop" />

## Source

Copy it into `src/components/ui/` as `drag-drop.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `drag-drop.tw.css`, imported where Tailwind runs.

<source-flavor name="drag-drop">

<<< ../../registry/drag-drop.css

<<< ../../registry/drag-drop.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** items have `data-drag`, and `data-grabbed` while dragged; zones have `data-drop`, and `data-over` while it's over them; the item it would land before has `data-drop-before`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="drag-drop" />
