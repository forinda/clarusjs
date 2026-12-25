---
title: "Command palette"
group: "Overlay"
order: 38
description: "A dialog with a search field over grouped commands: ⌘K opens it, typing filters, Enter runs one."
---

# Command palette

<p class="td-lead">A dialog with a search field over grouped commands: ⌘K opens it, typing filters, Enter runs one.</p>

<div class="demo-frame"><command-demo /></div>

## When to use

<when-to-use name="command" />

## Usage

It's a [Dialog](/components/dialog) holding a search field and a [Listbox](/components/listbox) driven from it. ⌘K, or Ctrl+K, opens it from anywhere on the page (`shortcut` changes the key; `''` turns it off), and so does a `dialog-trigger` aimed at its `id`. (The demo here uses ⌘J: this site keeps ⌘K for its own search.) Each command is `{ value, label }`, with an optional `description` (matched by the search), `disabled` and `group`. Typing filters them, ↑ ↓ move through what's left, and Enter or a click runs one: `(select)` sends its value, the palette closes and focus goes back to where it was. While nothing is typed, the last three commands run (starting with `recent`) come first, under Recent.

The demo's commands change the panel under the trigger. `commands` can change too: Close issue is disabled until an issue is open, and Sign out becomes Sign in.

<<< ../../registry/command-demo.tscl

## Examples

### Jump to a page

<div class="demo-frame"><command-pages-demo /></div>

<<< ../../registry/command-pages-demo.tscl

## Keyboard

<key-table name="command" />

## API

<component-api name="command" />

## Source

Copy it into `src/components/ui/` as `command.tscl`, with Dialog's and Listbox's CSS imported once. Or the Tailwind version (switch below): the same look in Tailwind utilities, `command.tw.tscl` copied as `command.tscl` with `command.tw.css` beside it.

<source-flavor name="command">

<<< ../../registry/command.tscl

<<< ../../registry/command.tw.tscl

<<< ../../registry/command.tw.css

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `command`, `command-input`, `command-hint`, and its dialog's `title` (hidden but for screen readers); its dialog has `data-command-palette`, and the list inside is Listbox's (`listbox-root`, `listbox`).
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="command" />
