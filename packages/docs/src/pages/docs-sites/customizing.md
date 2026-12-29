---
title: "Customizing the theme"
group: "Theme"
order: 4
description: "Change the theme: regions at every width, slots, replacing a part with your own, and design tokens."
---

# Customizing the theme

<p class="td-lead">Restyle the theme with tokens, add to it through slots, or replace any of its parts with a component of your own.</p>

## Regions at every width

| Width | Sidebar | On this page | Social links |
|---|---|---|---|
| 1280px and wider | beside the content | a column on the right | icons in the header |
| 1024 to 1279px | beside the content | a box above the content | in the ⋯ menu |
| below 1024px | a drawer from ☰ | a box above the content | at the bottom of the drawer |

The drawer and the ⋯ menu are native popovers: they open and close without JavaScript, and Escape or a click outside closes them. While the drawer is open the page behind it is inert, so Tab and screen readers stay in it (a small script; without it the drawer still works), and closing it puts focus back on ☰. The header stays at the top while reading. Below 1024px the header's links move into the drawer too {since=0.20.0}.

## Slots

Add your own content in place, without copying the layout:

```tscl
<docs-theme [config]="config" [title]="title" [path]="path">
  <slot />
  @slot('sidebar-top') {<a class="banner" href="/learn">New: the learning path</a>}
  @slot('footer') {<p>© Acme</p>}
</docs-theme>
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
| `tab-bar.tscl` {since=0.20.0} | with `mobileNav: 'tabs'`, the phone tab bar and its More sheet | `config`, `path` | |
| `local-nav.tscl` {since=0.20.0} | with `mobileNav: 'tabs'`, the section bar: ☰ section · page, and "On this page" as a sheet | `config`, `path`, `title`, `headings` | |
| `mega-menu.tscl` {since=0.20.0} | a mega-menu panel's contents (in the header's menu popover) | `config`, `path`, `entry` | |

```tscl
@import siteHeader from '@clarusjs/theme-docs/parts/header.tscl'
<script lang="ts">
  import { config } from '../theme.config.ts'
  const { path = '/' } = defProps<{ path?: string }>()
</script>

<fragment>
  <site-header [config]="config" [path]="path" />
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

<footer class="td-site-footer">
  <slot>@if (config.footer) {<p>{{ config.footer }}</p>}</slot>
  <nav><a href="https://github.com/acme/docs">GitHub</a></nav>
</footer>
```

The names are `header`, `sidebar`, `contents`, `pageFooter`, `footer`, `tabBar`, `localNav` and `megaMenu`. Your file gets the same inputs as the part it replaces (see the table above), and must have the same slots, since the layout fills them; it needn't declare every input, but any input it requires must be one the layout passes. It may be anywhere in the project: its styles and islands are built like those of your own components. A mistake is a build error that says what to fix. Starting from a copy of the theme's part keeps its classes, so the theme's CSS still applies. This site's footer is replaced this way.

### Copying a part {since=0.19.0}

`clarusjs-docs-eject` copies a part into your site, ready to edit and to build:

```sh
npx clarusjs-docs-eject header          # to src/theme/header.tscl; --to <path> for another place
```

The copy's imports point at the package (`@clarusjs/theme-docs/search.tscl`), so it builds as it is, and the command prints the `components` line to add. Its first line records the theme's version and the part as it was. When an upgrade changes that part, `vite build` and the dev server warn, naming the file to compare yours with and its revision. Once you've brought over what you want, mark the copy current with that revision:

```sh
npx clarusjs-docs-eject --stamp src/theme/header.tscl --revision 3f2a9c01b7de
```

If the theme changed again in between (another upgrade), the revision no longer matches and nothing is marked: compare again. A copy uses the theme's internals (its other files and class names), which can change in any release: the warning is your cue to look. To add to a part rather than change it, a slot is lighter: nothing to keep up to date.

## Tokens

The theme's colours and fonts are CSS custom properties on `:root`, so you can restyle it from your own stylesheet without overriding its rules. It reads the `--ui-*` tokens of [`@clarusjs/ui`](https://ui.clarusjs.com/components), so one set of tokens styles the theme and the UI parts alike:

```css
:root {
  --ui-accent: #7c3aed;
  --sidebar-width: 280px;
}
```

When a `--ui-*` token isn't set (a site without `@clarusjs/ui`), the theme uses its own value. Its older names still work: each reads its `--ui-*` token, so setting `--accent` itself still changes the theme, though not the UI parts.

| Token | Reads | What |
|---|---|---|
| `--bg`, `--fg`, `--muted`, `--rule` | `--ui-bg`, `--ui-fg`, `--ui-muted`, `--ui-border` | page, text, secondary text, lines |
| `--accent` | `--ui-accent` | links, the current page, focus rings |
| `--surface`, `--accent-soft` | derived from the above | raised surfaces (a step from `--bg` toward `--fg`), the accent's tint |
| `--code-bg`, `--shiki-bg` | `--surface` (`--code-bg`) | inline code, and highlighted code blocks |
| `--line-highlight`, `--line-add`, `--line-remove` | the theme's own | highlighted and diff lines in code |
| `--sans`, `--mono` | `--ui-font`, `--ui-font-mono` | fonts |
| `--heading-font` | (none) | headings and the brand; without it they keep the page's font |
| `--callout-info`, `-tip`, `-warning`, `-danger` (each with `-soft`) | the theme's own (info: `--accent`) | a callout's edge, and with `-soft` its background (default `--accent-soft`) |
| `--table-code-wrap` {since=0.14.0} | the theme's own (`normal`) | code in a table: `nowrap` keeps each on one line, and the table scrolls sideways instead |
| `--header-height`, `--sidebar-width`, `--toc-width`, `--page-width` | the theme's own | layout sizes (`--page-width`: the widest the page gets; the header lines up with it) |
| `--td-content-width`, `--td-wide-width` {since=0.16.0} | the theme's own (`760px`, `--page-width`) | the content column's width; a `wide` page's (the layout's `wide` input: the whole column beside the sidebar, or up to `--td-wide-width` without one). Prose lines stay at `--content-measure` either way |
| `--content-measure` {since=0.19.0} | the theme's own (`70ch`; lessons `68ch`) | the longest a line of prose gets (paragraphs, lists, quotes), on docs pages and lessons; code, tables and demos keep the column's width. Prose is never wider than its column: past `--td-content-width` (less its padding), raise that too |

Corners, shadows, font weights and the focus ring read the same scales (`--ui-radius-sm`, `-md`, `-lg` and `-full`, `--ui-shadow`, `--ui-weight-medium`, `-semibold` and `-bold`, `--ui-focus-width` and `--ui-focus-offset`). Text sizes read `@clarusjs/ui`'s scale (`--ui-text-xs` to `--ui-text-2xl`, one 1.2 ratio) through the theme's `--text-xs` … `--text-4xl`, so the docs and the ui parts on them share it. Prose reads at `--text-body` (1rem). Set `--ui-font-size` or `--ui-type-ratio` to move the whole scale, or a `--text-*` step for the docs alone.

One colour for both modes is one rule, as above: the theme's tokens are in a cascade layer, so a plain `:root` rule wins in light and dark alike. For a colour per mode, give both in the same rule with `light-dark()`: the theme sets `color-scheme` for the mode the reader is in (the toggle, or the system's setting), and the browser picks the matching one. The derived tokens follow.

```css
:root {
  --ui-accent: light-dark(#7c3aed, #a78bfa);
}
```

### Prefixed tokens and parts {since=0.15.0}

The theme's rules read prefixed tokens: `--td-bg`, `--td-fg`, `--td-muted`, `--td-rule`, `--td-accent`, `--td-accent-soft`, `--td-surface` and `--td-code-bg`. Each defaults to its name above (`--td-bg: var(--bg)`), so you can set either. The unprefixed names stay as aliases for now, and removing them later will be a breaking change. Set the prefixed names in new CSS, because `--bg` and `--accent` are names your own stylesheet may use too. The prefixed names take their values on `:root`, so set an old name there too. Set on an inner element (`.hero { --accent: red }`), it no longer recolours the theme's parts inside that element. Set `--td-accent` there instead.

Each part has its own background and text, which default to what it shows today:

| Token | Default | Where |
|---|---|---|
| `--td-header-bg`, `--td-header-fg` | `--td-bg`, `--td-fg` | the header |
| `--td-sidebar-bg`, `--td-sidebar-fg` | `--td-bg`, `--td-fg` | the sidebar, and its drawer on phones |
| `--td-toc-bg`, `--td-toc-fg` | `--td-bg`, `--td-fg` | "On this page" |
| `--td-footer-bg`, `--td-footer-fg` | `--td-bg`, `--td-muted` | the site footer |

```css
:root { --td-sidebar-bg: var(--td-surface); }
```

A part's own links and labels keep their colours (`--td-muted`, `--td-accent`), so check their contrast on a background you set.

### An accent per section {since=0.15.0}

A section can have its own accent, as one colour or one for light and one for dark:

```ts [src/sidebar.ts]
{ key: 'learn', title: 'Learn', href: '/learn/first-page', accent: { light: '#8a6100', dark: '#ffd23f' }, groups: [] }
```

The section's pages carry it on `<body>`, which gets `data-section="learn"` and sets `--td-accent` and its tint `--td-accent-soft`. Everything the theme colours with the accent follows: links, the current page, the crumb and focus rings. Your own CSS can key on `[data-section]` too, and read `--td-accent` to follow the section. `--accent` keeps the site's accent. A light and dark pair is written with `light-dark()`, so it follows the toggle. On this site, the Learn section uses the XP gold.

The value is set on `<body>`, and fragment navigation and client routes bring each new page's `<body>`, so the accent changes with the section. With a [`data-cl-swap`](/guide/fragment-navigation) region, `<body>` stays as it was, and so does its accent.

The theme's styles are written with Tailwind and shipped as a built stylesheet, so your site needs no Tailwind to use it. Its utilities are built on these tokens, so changing a token restyles them too. Only the utilities its own parts use are in it (`flex`, `bg-surface`…), with Tailwind's names: a site using Tailwind gets the same meaning for the same class.

All of the theme's CSS is in one cascade layer, `components.theme-docs`, ordered after Tailwind's `base` and before its `utilities` (`@layer theme, base, components, utilities`). So your Tailwind utilities win over the theme (`class="text-6xl"` on a heading, `lg:hidden` on an element the theme makes `flex`), and so does any CSS of yours outside a layer, whatever its specificity and whichever stylesheet loads first. The theme's rules still win over Tailwind's reset (`base`).

Every class the theme styles starts with `td-` (`.td-sidebar`, `.td-content`, `.td-lead`; theme-docs 0.14.0), so it never meets a class of your own: your site's `.content` or `.lead` is yours alone. Write your rules against the `td-` names; a part's modifier classes (`.td-callout.tip`, `.td-lesson-bar.ok`) sit next to them.


To keep the code on one line in one table only, put the table in a `td-nowrap` element, with blank lines around the Markdown table so it stays a table:

```md
<div class="td-nowrap">

| Attribute | Where |
|---|---|
| `data-cl-path-x="path"` | `<cl-island>`s of components bound with `[(x)]` |

</div>
```

## Looks

A look restyles the whole theme from one stylesheet: its fonts, corners, lines and markers. Its rules sit in the cascade layer after the theme's, `components.theme-docs-look`, so they win over the theme's (and the theme's utilities) whatever their specificity, and your own CSS outside layers still wins over them. Its tokens sit outside layers, like `@clarusjs/ui`'s, so import the look after `ui.css`, and set your own tokens after the look:

```css [src/styles/site.css]
@import '@clarusjs/ui/ui.css';
@import '@clarusjs/theme-docs/looks/bridge.css';
:root { --ui-cut: 6px; } /* after the look: yours wins */
```

**Bridge**, the built-in look, is an instrument panel drawn in lines: hairline rules, corners cut at 45°, a diamond before each section heading, "On this page" as a rail with a node per heading, and Chakra Petch, IBM Plex Sans and IBM Plex Mono. It loads no fonts: install them (Fontsource, or your own `@font-face`), or each falls back to the system stack. Tune it with its tokens:

| Token | Bridge sets | What |
|---|---|---|
| `--heading-font`, `--ui-font`, `--ui-font-mono` | Chakra Petch, IBM Plex Sans, IBM Plex Mono | headings, text, code |
| `--ui-cut`, `--ui-cut-sm` | `10px`, `6px` | the corner cut on panels (code, callouts, quizzes) and on buttons |
| `--ui-mesh`, `--ui-web` | a hairline grid; spokes and rings | ground textures for your own patches: `background: var(--ui-mesh)` on a layer behind a hero, masked to fade out (`mask-image: radial-gradient(closest-side, #000 30%, transparent)`). The theme paints neither |
| `--ui-radius`, `--ui-radius-*` | `0px` | no rounding beside the cuts |
| `--ui-shadow` | a 1px ring | floating panels are outlined, not shadowed |

### Writing your own

A look is a CSS file: its tokens on `:root`, then its rules in that layer. Declare the layer order first, so it holds whichever stylesheet loads first:

```css [src/looks/acme.css]
@layer theme, base, components, utilities;
@layer components.theme-docs, components.theme-docs-look;
:root {
  --heading-font: 'Fraunces', Georgia, serif;
  --ui-radius: 2px;
}
@layer components.theme-docs-look {
  .td-content h2 { border-bottom: 1px solid var(--rule); padding-bottom: 6px; }
}
```

Set tokens for what they cover, and write rules for the rest: the theme's classes in [Parts](#parts) and the tables above are what a look can rely on. A clip (`clip-path`) also cuts a focusable element's outside focus ring, so give those an inside one (`outline-offset` below zero), as Bridge does.
