---
title: "Sidebar and navigation"
group: "Theme"
order: 2
description: "The sidebar from your pages folder: groups, order, icons; edit links and last-updated dates."
---

# Sidebar and navigation

<p class="td-lead">The sidebar is built from <code>src/pages</code>: each page's frontmatter puts it in a group, in order.</p>

## Sidebar from the pages

Instead of listing every page, let the theme read them. Add its Vite plugin, which reads `src/pages` while the site builds (and again in dev when a page changes):

```ts
// vite.config.ts
import { themeDocs } from '@clarusjs/theme-docs/vite.js'

export default defineConfig({ plugins: [themeDocs(), clarusjs({ sources: [markdown()] })] })
```

Then `pagesNav(sections, pages)` fills each section's sidebar from its folder, `src/pages/<section key>/`:

```ts
import { pagesNav, type ThemeConfig } from '@clarusjs/theme-docs/nav.ts'
import pages from 'virtual:theme-docs/pages'

export const config: ThemeConfig = {
  brand: { text: 'acme' },
  sections: pagesNav([
    { key: 'guide', title: 'Guide', href: '', groups: [
      { title: 'Basics', icon: 'book', items: [] }, // sets the group order
      { title: 'Deploying', icon: 'rocket', collapsed: true, items: [] },
      { title: 'More', items: [{ title: 'Playground', href: '/playground', order: 9 }] }, // not under guide/
    ] },
  ], pages),
}
```

```md
---
title: "Start"
group: "Basics"
order: 1
---
```

- **Group:** the frontmatter `group`, else the page's subfolder (`guide/advanced/x.md` is in "Advanced"), else the section's title.
- **Title:** the frontmatter `title`, else the first `# ` heading; a `.tscl` page uses its layout's `[title]="'…'"`.
- **Order:** lowest `order` first, then by title. Groups the config doesn't name come after its own, in the order of their first page.
- **Left out:** `sidebar: false`, a page with `layout: false` (it has no sidebar to come back to), dynamic routes (`[step].tscl`) and files or folders starting with `_`.
- **Pages left out still get their section's sidebar:** a page no item links to (`sidebar: false`, or a route the config doesn't list) shows the sidebar of the section whose `key` is its first path segment (`/guide/old-migration` → `guide`), with no item marked current and no previous or next link.
- **The config wins:** an item it lists replaces the page with the same `href`, so it can rename or move a page and add entries that aren't pages.
- An empty `href` on a section means its first page.
- **Icons and collapsing:** a group's `icon` shows beside its title (`info`, `code`, `box`, `shield`, `download`, `book`, `terminal`, `sparkles`, `layers`, `wrench`, `rocket`, `file`, and for a component library's groups `form`, `pointer`, `table`, `panel`, `overlay`, `menu`, `chart`, `message`, `image`, `grid`), and `collapsed: true` keeps it closed until opened. The group holding the current page is always open, and opening and closing needs no JavaScript.
- **A flat list** {since=0.46.0}: `flat: true` on a section lists its pages as plain links, without group headings: for a section of a few pages, or one whose only group is named after it, where a heading and its box would sit mostly empty. The pages keep their groups' order (nested groups too), the current one is marked and badges stay. It holds on phones too, in the drawer. The crumb still names the group. This site's Components section is one.
- **Groups inside groups:** an item with `items` is a group of its own, `{ title: 'Migrations', collapsed: true, items: [...] }`, to any depth. It shows as a nested list under its parent's pages, opening and closing like the groups above it, and its `collapsed` works the same way: every group holding the current page is open. A page's frontmatter `group` can name a nested group, which ranks among its parent's pages as its first page does. Previous and next go through the pages in sidebar order, into and out of nested groups; the crumb names the top-level group. Icons show on top-level groups only. This section's Theme › Lessons group is one.
- **Badges:** a page's frontmatter `badge: "New"` (or an item's `badge`) shows a small label beside it.
- **Header menus:** sections with the same `menu` (`menu: 'Docs'`) share one header entry: a button that opens a menu of their links, where the first of them is. It closes on Escape and on a click outside, without JavaScript. List a menu's sections next to each other so the drawer and the header keep the same order.
- **Mega-menu panels** {since=0.20.0}: give a menu's sections a `description` (one line) and an `icon` (the group icons' names), and the menu opens as a wide panel instead: the sections in columns, each with its icon, title and description (two lines at most). Arrow keys, <kbd>Home</kbd> and <kbd>End</kbd> move through it, and <kbd>Tab</kbd> out of it closes it. A menu without descriptions stays a compact list. This site's Docs menu is one:

  ```ts
  { key: 'guide', title: 'Guide', href: '/guide/start', menu: 'Docs', icon: 'book', description: 'Build a site, step by step', groups: […] }
  ```
- **When the header is full** {since=0.20.0}: from 1024px, entries that don't fit the row (long names, a translation) fold into a **More** menu at its end, the last ones first; the current section's entry never folds. A folded menu shows in More as a labelled group. Without JavaScript the row scrolls sideways instead.
- **Links to your other sites:** `links: [{ label: 'UI', href: 'https://ui.example.com' }]` puts them in the header after the section links, with ↗, from 1024px wide {since=0.20.0}. The header's row never wraps; below 1024px its links move into the drawer.
- **The drawer** (below 1024px): "Menu", a switch between the sections (leave one out with `switch: false` on it), the groups, and a row of links at the bottom: every header entry the switch doesn't hold (a header menu as a group that opens in place, the current section's open), then the header's `links`, the config's `menuLinks` (`[{ label: 'Releases', href: '/releases' }]`) and its `social` links, each address once {since=0.20.0}. So every header item is reachable from the drawer.

Only the titles, groups and orders reach the browser (for pages it renders itself, like client routes), never the files. For the types, add `/// <reference types="@clarusjs/theme-docs/pages.d.ts" />` to a `.d.ts` in your project. This site's sidebar is built that way: [sidebar.ts](https://github.com/forinda/clarusjs/blob/main/packages/docs/src/sidebar.ts).

## Phones

With `mobileNav: 'tabs'` {since=0.20.0}, phones and tablets (below 1024px) get a tab bar at the bottom of the window as well as ☰: the header's first two entries (a menu counts as one and opens its section holding the current page), **Search**, and **More**, a sheet: the sections of the menu holding the current page as tiles (with their icons and descriptions), each other menu as a row that slides in its own panel (‹ Back returns), then the header's other entries and links. A tab's label is its section's title, or its `tab` when that's too long (`tab: 'Docs'` beside `title: 'Documentation'`); a label still too long takes two lines, then ends in …, and the whole title stays its accessible name. Lessons keep their own bar at the bottom instead.

Inside a section, a bar under the header takes the place of ☰ and the compact "On this page": **☰ Section · Page** opens the section's drawer, and **On this page ›** opens the page's headings as a sheet from the bottom (a heading chosen closes it). The bar sticks to the top while the header is hidden; a long section name shortens first, so the page's name stays readable.

```ts
export const config = { mobileNav: 'tabs', sections: [{ key: 'learn', title: 'Learn', tab: 'Learn', icon: 'rocket', href: '/learn/start', groups: […] }, …] }
```

The bar sits above the phone's own navigation buttons and gesture bar (a page never reaches under them unless it sets `viewport-fit=cover`), with the safe area as padding where it does, as in an app installed to the home screen. The page keeps room for it at its bottom. Scrolling down hides the header and the tab bar, and scrolling up a little brings them back, so reading gets the whole screen; focus in either bar, or an open drawer or sheet, keeps them shown. While a text field has focus, the tab bar steps aside for the on-screen keyboard. Without `mobileNav`, phones keep ☰ and the drawer only.

## Edit links and last updated

Give the theme the pages `themeDocs()` read, and each page's footer gets an "Edit this page" link and the date of the last commit that changed its source file:

```ts
import pages from 'virtual:theme-docs/pages'

export const config: ThemeConfig = {
  // …
  editLink: 'https://github.com/acme/acme/edit/main/src/pages/:file', // :file = guide/start.md
  pages,
}
```

- **`:file`** is the page's source under `src/pages`, with its extension, so Markdown and `.tscl` pages both link right. A dynamic page (`releases/[version].tscl`) passes its route pattern as `source` and links to that file.
- **Last updated** comes from one `git log` for all pages, the same one the sitemap uses. A page git doesn't know yet (not committed) shows no date. In CI, check out the full history (`fetch-depth: 0` on GitHub Actions): a shallow clone dates every page to the last commit.
- `editLink` can still be a function of the route, for links that aren't one pattern.
