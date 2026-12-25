---
title: "Sidebar"
group: "Menu"
order: 40
description: "App navigation beside the page that collapses, and opens as a panel on phones."
---

# Sidebar

<p class="td-lead">App navigation beside the page that collapses, and opens as a panel on phones.</p>

<div class="demo-frame"><sidebar-demo /></div>

## When to use

<when-to-use name="sidebar" />

## Usage

The parts come from `@clarusjs/ui-primitives`; the look is `sidebar.css`, imported once.

<<< ../../registry/sidebar-demo.tscl

## Examples

### Mail folders

Folders with their unread counts, the open one marked with `aria-current`, and the pane beside it showing that folder.

<div class="demo-frame"><sidebar-app-demo /></div>

<<< ../../registry/sidebar-app-demo.tscl

### Starts collapsed

A reading layout whose sidebar starts folded away (`[collapsed]`), giving the article the room; the trigger brings the chapters back.

<div class="demo-frame"><sidebar-collapsed-demo /></div>

<<< ../../registry/sidebar-collapsed-demo.tscl

## API

<component-api name="sidebar" />

## Keyboard

<key-table name="sidebar" />

## Source

Copy it into `src/components/ui/` as `sidebar.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `sidebar.tw.css`, imported where Tailwind runs.

<source-flavor name="sidebar">

<<< ../../registry/sidebar.css

<<< ../../registry/sidebar.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `sidebar`, `sidebar-trigger`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="sidebar" />
