---
title: "Avatar"
group: "Media"
order: 10
description: "A round picture of someone, or their initials."
---

# Avatar

<p class="td-lead">A round picture of someone, or their initials.</p>

<div class="demo-frame"><avatar-demo /></div>

## When to use

<when-to-use name="avatar" />

## Usage

Without a `src`, or when the picture fails to load (a 404, blocked, offline), the fallback shows: `fallback` (initials) or what fills the `fallback` slot (an icon), with `role="img"` named by `alt`. The root's `data-state` is `loading`, `loaded` or `error`, so your CSS can follow it; `delay` shows the fallback while a slow picture loads, after that many milliseconds. The server renders the picture as before: a working one needs no JavaScript to show.

<<< ../../registry/avatar-demo.tscl

## Examples

### Shared with

Who a document is shared with: the first four overlap, then how many more, each named for screen readers.

<div class="demo-frame"><avatar-shared-demo /></div>

<<< ../../registry/avatar-shared-demo.tscl

### Comments

A thread's authors: a picture, or initials when there's none or it fails to load.

<div class="demo-frame"><avatar-comments-demo /></div>

<<< ../../registry/avatar-comments-demo.tscl

## API

<component-api name="avatar" />

## Source

Copy it into `src/components/ui/` as `avatar.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="avatar">

<<< ../../registry/avatar.tscl

<<< ../../registry/avatar.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Inner pieces:** `parts` takes an object of attributes (`class`, `style`, `data-*`) for each of `image`, `fallback`, spread on that piece: `[parts]="{ image: { class: 'my-image' } }"`.
- **Selectors:** `data-part` names `avatar`, `avatar-image`, `avatar-fallback`; `data-state` (`loading`, `loaded`, `error`) on the root.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="avatar" />
