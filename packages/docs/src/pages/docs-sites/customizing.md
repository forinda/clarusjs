---
title: "Customizing the theme"
group: "Theme"
order: 4
description: "Change the theme: regions at every width, slots, replacing a part with your own, and design tokens."
---

# Customizing the theme

<p class="lead">Restyle the theme with tokens, add to it through slots, or replace any of its parts with a component of your own.</p>

## Regions at every width

| Width | Sidebar | On this page | Social links |
|---|---|---|---|
| 1280px and wider | beside the content | a column on the right | icons in the header |
| 1024 to 1279px | beside the content | a box above the content | in the ⋯ menu |
| below 1024px | a drawer from ☰ | a box above the content | at the bottom of the drawer |

The drawer and the ⋯ menu are native popovers: they open and close without JavaScript, and Escape or a click outside closes them. While the drawer is open the page behind it is inert, so Tab and screen readers stay in it (a small script; without it the drawer still works), and closing it puts focus back on ☰. The header stays at the top while reading. Below 700px the section links move into the drawer too.

## Slots

Add your own content in place, without copying the layout:

```tscl
<theme [config]="config" [title]="title" [path]="path">
  <slot />
  @slot('sidebar-top') {<a class="banner" href="/learn">New: the learning path</a>}
  @slot('footer') {<p>© Acme</p>}
</theme>
```

The slots are `header-end` (in the header, before the theme toggle: a site's own button or menu, kept across navigations), `sidebar-top`, `sidebar-bottom`, `content-top`, `content-bottom` and `footer` (it replaces `config.footer`).

This site fills `sidebar-bottom` with links for the phone drawer, hidden from 1024px by its own CSS (`src/layouts/docs.tscl`). Its version menu isn't a slot: the theme draws it at the top of the sidebar when the config has `versions` ([Versioned docs](/docs-sites/versioned-docs)).

## Parts

The layout is made of parts, each a component in `@clarusjs/theme-docs/parts/`. Use them on their own when you compose a layout of your own:

| Part | What | Inputs | Slots |
|---|---|---|---|
| `header.tscl` | the menu button, brand, section links, Learn status, search, social links, theme toggle | `config`, `path`, `app` | `end` |
| `sidebar.tscl` | the page list: a drawer below 1024px, beside the content from 1024px | `config`, `path` | `top`, `bottom` |
| `contents.tscl` | "On this page": a column, or with `inline` a box above the content | `headings`, `inline` | |
| `page-footer.tscl` | the edit link, last updated, and the previous and next pages | `config`, `path`, `source` | |
| `footer.tscl` | the site footer: `config.footer` | `config` | default |

```tscl
@import siteHeader from '@clarusjs/theme-docs/parts/header.tscl'
<script lang="ts">
  import { config } from '../theme.config.ts'
  const { path = '/' } = defProps<{ path?: string }>()
</script>

<fragment>
  <siteHeader [config]="config" [path]="path" />
  <main><slot /></main>
</fragment>
```

## Replacing a part

To change a part's markup rather than add to it, give `themeDocs()` a file of your own for it. The layout uses yours in place of the theme's; the other parts stay the theme's:

```ts [vite.config.ts]
themeDocs({ components: { footer: '/src/theme/footer.tscl' } })
```

```tscl
{{-- src/theme/footer.tscl --}}
<script lang="ts">
  import type { ThemeConfig } from '@clarusjs/theme-docs/nav.ts'
  const { config } = defProps<{ config: ThemeConfig }>()
</script>

<footer class="site-footer">
  <slot>@if (config.footer) {<p>{{ config.footer }}</p>}</slot>
  <nav><a href="https://github.com/acme/docs">GitHub</a></nav>
</footer>
```

The names are `header`, `sidebar`, `contents`, `pageFooter` and `footer`. Your file gets the same inputs as the part it replaces (see the table above), and must have the same slots, since the layout fills them; it needn't declare every input, but any input it requires must be one the layout passes. It may be anywhere in the project: its styles and islands are built like those of your own components. A mistake is a build error that says what to fix. Starting from a copy of the theme's part keeps its classes, so the theme's CSS still applies. This site's footer is replaced this way.

## Tokens

Every colour, font and size is a CSS custom property on `:root`, so you can restyle the theme from your own stylesheet without overriding its rules:

```css
:root {
  --accent: #7c3aed;
  --accent-soft: rgba(124, 58, 237, 0.1);
  --sidebar-width: 280px;
}
```

| Token | What |
|---|---|
| `--bg`, `--surface`, `--fg`, `--muted`, `--rule` | page, raised surfaces, text, secondary text, lines |
| `--accent`, `--accent-soft` | links, the current page, focus rings, and their tint |
| `--code-bg`, `--shiki-bg` | inline code, and highlighted code blocks |
| `--line-highlight`, `--line-add`, `--line-remove` | highlighted and diff lines in code |
| `--sans`, `--mono` | fonts |
| `--header-height`, `--sidebar-width`, `--toc-width`, `--page-width` | layout sizes (`--page-width`: the widest the page gets; the header lines up with it) |

Dark mode redefines the colour tokens under `prefers-color-scheme: dark` and `[data-theme='dark']` (the toggle); redefine yours in the same places.

The theme's styles are written with Tailwind and shipped as a built stylesheet, so your site needs no Tailwind to use it. Its utilities are built on these tokens, so changing a token restyles them too. Only the utilities its own parts use are in it (`flex`, `bg-surface`…), with Tailwind's names: a site using Tailwind gets the same meaning for the same class.

All of the theme's CSS is in one cascade layer, `components.theme-docs`, ordered after Tailwind's `base` and before its `utilities` (`@layer theme, base, components, utilities`). So your Tailwind utilities win over the theme (`class="text-6xl"` on a heading, `lg:hidden` on an element the theme makes `flex`), and so does any CSS of yours outside a layer, whatever its specificity and whichever stylesheet loads first. The theme's rules still win over Tailwind's reset (`base`).
