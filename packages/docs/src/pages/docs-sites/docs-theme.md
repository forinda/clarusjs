---
title: "Docs theme"
group: "Theme"
order: 1
description: "Build a documentation site with @clarusjs/theme-docs: install it, wrap its layout, and its settings."
---

<moved-sections />

# Docs theme

<p class="td-lead">This site's look is a package, <code>@clarusjs/theme-docs</code>: a layout with a header, a sidebar, the content and "On this page", light and dark modes, copy buttons and callouts.</p>

## Use it

```sh
pnpm add -D @clarusjs/theme-docs
```

Wrap the theme's layout in your own, with your settings:

```tscl
{{-- src/layouts/docs.tscl --}}
@import docsTheme from '@clarusjs/theme-docs/layout.tscl'
<script lang="ts">
  import type { Heading } from '@clarusjs/theme-docs/nav.ts'
  import { config } from '../theme.config.ts'
  const { title, path = '/', description = '', headings = [] } = defProps<{
    title: string
    path?: string
    description?: string
    headings?: Heading[]
  }>()
</script>

<docs-theme [config]="config" [title]="title" [path]="path" [description]="description" [headings]="headings"><slot />@slot('title') {<slot name="title"></slot>}</docs-theme>
```

With [Markdown pages](/docs-sites/markdown-pages), point `layout` at this file: each page's title, description and headings are passed along. Add `titleSlot: 'title'` to `markdown()` {since=0.18.0}: each page's `<h1>` then goes in the layout's `title` slot, which your layout passes on as above, so on a phone "On this page" comes after the title for screen readers too, not between the crumb and the title. Every layout your Markdown pages use must pass the slot on, or their title is lost.

## Settings

```ts
// src/theme.config.ts
import type { ThemeConfig } from '@clarusjs/theme-docs/nav.ts'

export const config: ThemeConfig = {
  brand: { text: 'acme', accent: '.dev', logo: '/logo.svg' },
  siteUrl: 'https://acme.dev', // structured data (JSON-LD) per page
  sections: [
    { key: 'guide', title: 'Guide', href: '/guide/start', groups: [
      { title: 'Basics', items: [{ title: 'Start', href: '/guide/start' }] },
    ] },
  ],
  social: [
    { label: 'GitHub', href: 'https://github.com/acme/acme', icon: 'github' },
    { label: 'npm', href: 'https://www.npmjs.com/package/acme', icon: 'npm' },
  ],
  editLink: 'https://github.com/acme/acme/edit/main/src/pages/:file', // see below
  footer: 'MIT licensed.',
  codeGroups: 'scroll', // ::: code-group tabs on one row that scrolls; 'wrap' (the default) wraps them
}
```

`codeGroups: 'scroll'` suits a site whose groups hold many files: the tabs stay on one row and the code doesn't move down. A group's own `:wrap` or `:scroll` wins ([Many tabs, one row](/docs-sites/code-blocks#many-tabs-one-row)).

A page belongs to the section whose sidebar lists it: the section is marked in the header, its groups fill the sidebar, and previous/next follow its order. Pages in no section, like a home page, get the header and footer only.

## A home page {since=0.19.0}

A page in no section is a home page: no sidebar. Its content keeps the reading column's width unless the layout gets `[wide]="true"`, as here. Two parts build one, both stateless (no JavaScript) and styled from the theme's tokens, so they follow the site's accent in both modes:

```tscl [src/pages/index.tscl]
<script lang="ts">
  import docsLayout from '@clarusjs/theme-docs/layout.tscl'
  import homeHero from '@clarusjs/theme-docs/hero.tscl'
  import homeFeatures from '@clarusjs/theme-docs/features.tscl'
  import { config } from '../config.ts'
</script>

<docs-layout [config]="config" [title]="'acme'" [wide]="true">
  <home-hero
    [title]="'acme'"
    [tagline]="'Docs that ship nothing.'"
    [text]="'Write Markdown, get a fast static site.'"
    [image]="{ src: '/logo.svg', alt: '' }"
    [actions]="[{ text: 'Get started', href: '/guide/introduction' }, { text: 'GitHub', href: 'https://github.com/acme/acme', kind: 'ghost' }]"
  >
    @slot('aside') {<pre><code>pnpm add acme</code></pre>}
  </home-hero>
  <home-features [title]="'Why acme'" [items]="[
    { title: 'Fast', text: 'Plain HTML, no client JavaScript.', icon: 'book' },
    { title: 'Typed', text: 'Every page is checked.', href: '/guide/types' },
  ]" />
</docs-layout>
```

- **`hero`:** `title` (the page's `<h1>`), `tagline`, `text`, `image` (above the title; an empty `alt` for a logo that only decorates) and `actions` (`kind: 'ghost'` for an outlined one). Its default slot goes under the text; the `aside` slot sits beside it from 960px, below it on narrower screens.
- **`features`:** `items`, each a `title`, `text`, an optional `icon` (a [sidebar icon](/docs-sites/sidebar) name) and an optional `href`, which makes the whole card the link's target. `title` gives the grid an `<h2>`; set `id` when a page has two grids.

Restyle them from `.td-hero` and `.td-features` in your CSS.

## Translating the theme {since=0.15.0}

The theme's own text (Skip to content, the menu buttons, On this page, the search, the copy button, the theme toggle, Last updated, the pager and the version menu) is English. On a site in another language, give it in `labels`, by key; `{n}`, `{query}`, `{label}` and `{version}` are filled in:

```ts
export const config = {
  lang: 'fr',
  labels: {
    onThisPage: 'Sur cette page',
    search: 'Rechercher',
    searchDocs: 'Rechercher dans la doc',
    noResults: 'Aucun résultat pour « {query} »',
    results: '{n} résultats',
    copy: 'Copier',
    copied: 'Copié',
    previous: 'Précédent',
    next: 'Suivant',
  },
  // …
}
```

A label you leave out stays English, marked `lang="en"` so screen readers read it as English. The keys and their English text are `LABELS`, exported from `@clarusjs/theme-docs/nav.ts`. A lesson's header and action bar take them too (`leaveLesson`, `lessonOf`, `steps`, `back`, `stepOf`, `continue`, `check`, `pickAnswer`, `correct`, `notQuite`…) {since=0.16.0}, and so do the learn path and the progress board (`learn`, `lessons`, `doneOf`, `yourProgress`, `badges`, `resetProgress`…) and the quiz (`showAnswer`, `answerShown`, `quizPick`, `quizRight`, `quizWrong`…) {since=0.16.0}. Badge names and their descriptions stay English.

The layout passes the labels to its own parts, and the lesson layout and progress page to the learn path and board. The copy button and the quiz that [`markdown()`](/reference/content) puts in a page get none, so on a translated site point its `copy` and `quiz` options at components of your own that pass them on:

```tscl [src/components/copy.tscl]
@import themeCopy from '@clarusjs/theme-docs/copy.tscl'
<script lang="ts">
  import { labelsOf } from '@clarusjs/theme-docs/nav.ts'
  import { config } from '../theme.config.ts'
  const props = defProps<{ label?: string }>()
</script>
<theme-copy [label]="props.label" [labels]="labelsOf(config)" />
```

```tscl [src/components/quiz.tscl]
@import themeQuiz from '@clarusjs/theme-docs/quiz.tscl'
<script lang="ts">
  import { labelsOf } from '@clarusjs/theme-docs/nav.ts'
  import { config } from '../theme.config.ts'
  const props = defProps<{ name: string; question: string; options: string[]; answer: number }>()
</script>
<theme-quiz [name]="props.name" [question]="props.question" [options]="props.options" [answer]="props.answer" [labels]="labelsOf(config)">
  @slot('question') { <slot name="question">{{ props.question }}</slot> }
  <slot />
</theme-quiz>
```

## Config reference

### ThemeConfig

What the layout's `config` input takes (`import type { ThemeConfig } from '@clarusjs/theme-docs/nav.ts'`). Only `brand` and `sections` are required.

| Field | Type | Default | What it does |
|---|---|---|---|
| `brand` | `{ text, accent?, logo? }` | | The name in the header; `accent` is shown in the brand colour, `logo` before it |
| `sections` | `Section[]` | | The header's sections, each with its sidebar `groups`; `menu` groups sections under one header button, `switch: false` leaves one out of the drawer's switch ([Sidebar](/docs-sites/sidebar)) |
| `siteUrl` | `string` | | The public address, for each page's structured data (no trailing slash) |
| `image` {since=0.19.0} | `string` | | The site's social card picture (a full URL, or a path from the site's root), as each page's structured data's `image`. Give it the plugin's `site.image` |
| `lang` {since=0.13.0} | `string` | `'en'` | The pages' language, as `<html lang>` (`'en-GB'`, `'fr'`) |
| `labels` {since=0.15.0} | `Partial<Labels>` | English | The theme's own text in the site's language: see [Translating the theme](#translating-the-theme) |
| `social` | `{ label, href, icon }[]` | `[]` | Icon links at the right of the header and the bottom of the drawer; `icon` is `'github'`, `'npm'` or `'link'` |
| `links` | `{ label, href }[]` | `[]` | Links to your other sites in the header, with ↗, from 1024px wide; below, in the drawer ([Sidebar](/docs-sites/sidebar)) |
| `menuLinks` | `{ label, href }[]` | `[]` | Links at the bottom of the phone drawer, before `social` |
| `editLink` | `string \| (path) => string` | none | "Edit this page": a pattern with `:file` (the page's file under the pages folder), or a function of the route ([Edit links and last updated](/docs-sites/sidebar#edit-links-and-last-updated)) |
| `pages` | `PageInfo[]` | | The pages as `themeDocs()` reads them (`import pages from 'virtual:theme-docs/pages'`), for `editLink` patterns and "Last updated" |
| `learn` | `{ section, progress, layout? }` | none | The section whose pages are lessons, its progress page, and where a step's code goes ([Lessons](/docs-sites/lessons)) |
| `search` | `boolean` | `false` | A search button, and Ctrl/⌘K and `/`, in the header ([Search](/docs-sites/search)) |
| `mobileNav` {since=0.20.0} | `'drawer' \| 'tabs'` | `'drawer'` | Below 1024px: ☰ and the drawer, or also a tab bar at the bottom (the header's first two entries, Search and More) ([Sidebar](/docs-sites/sidebar#phones)) |
| `codeGroups` | `'wrap' \| 'scroll'` | `'wrap'` | How a `::: code-group`'s tabs lay out when they don't fit ([Many tabs, one row](/docs-sites/code-blocks#many-tabs-one-row)) |
| `viewTransitions` | `boolean` | `false` | Page changes cross-fade as view transitions where the browser has them; needs fragment navigation or client routes ([Navigation](/guide/navigation)) |
| `footer` | `string` | | The site footer's text |
| `versions` | `Versions \| null` | none | The version menu (`import versions from 'virtual:theme-docs/versions'`) ([Versioned docs](/docs-sites/versioned-docs)) |

### themeDocs()

The theme's Vite plugin (`import { themeDocs } from '@clarusjs/theme-docs/vite.js'`), listed before `clarusjs()`. Every option is optional.

| Option | Type | Default | What it does |
|---|---|---|---|
| `pages` | `string` | `'src/pages'` | The pages folder it reads for the sidebar, `virtual:theme-docs/pages`, search and llms.txt, from the Vite root |
| `search` | `boolean` | on | `false` writes no search index (it goes to the client output's `search/` after the build) ([Search](/docs-sites/search)) |
| `llms` | `{ title, summary?, site? }` | none | Writes `llms.txt` and `llms-full.txt` after the build ([llms.txt](/docs-sites/llms-txt)) |
| `versions` | `{ current, links?, menu?, all? }` | none | Versioned docs: serves `virtual:theme-docs/versions` from `versions.json` beside the Vite config ([Versioned docs](/docs-sites/versioned-docs)) |
| `components` | `{ header?, sidebar?, contents?, pageFooter?, footer?, tabBar?, localNav?, megaMenu? }` | none | Parts of the layout replaced by files of your own, from the Vite root ([Replacing a part](/docs-sites/customizing#replacing-a-part)) |
