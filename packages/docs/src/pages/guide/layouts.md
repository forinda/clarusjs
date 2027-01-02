---
title: "Layouts"
group: "Templates"
order: 9
description: "A layout is a component that renders the whole document around a page: its head, header, footer and a slot for the page. Slots, nesting, folder layouts."
---

# Layouts

<p class="td-lead">A layout is an ordinary component that renders the whole document (<code>&lt;html&gt;</code>, <code>&lt;head&gt;</code>, <code>&lt;body&gt;</code>) with a <code>&lt;slot /&gt;</code> where the page goes. A page wraps its content in the layout it imports; a folder's <code>+layout.tscl</code>, or the config, can wrap every page under it instead.</p>

## A layout and a page

```tscl
{{-- src/layouts/site.tscl --}}
@import '~/styles.css'
<script lang="ts">
  const { title = 'My site' } = defProps<{ title?: string }>()
</script>

<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{{ title }}</title>
  </head>
  <body>
    <header><a href="/">My site</a></header>
    <main><slot /></main>
    <footer>© 2026</footer>
  </body>
</html>
```

```tscl
{{-- src/pages/about.tscl --}}
@import siteLayout from '~/layouts/site.tscl'

<site-layout [title]="'About'">
  <h1>About us</h1>
  <p>Everything between the tags goes to the layout's slot.</p>
</site-layout>
```

The content belongs to the page that writes it: its `{{ }}` holes read the page's inputs and data, not the layout's. Layouts live in `src/layouts/` by convention ([project structure](/guide/project-structure)); any folder works.

## What the server adds

You write the document; clarusjs completes it when the page is served or built:

- **`<!doctype html>`** if the page has none.
- **Stylesheets:** every component's `<style>`, and the CSS files components import, as `<link>`s in the `<head>`.
- **The island loader**, only on a page that has islands. A page without islands ships no JavaScript.
- **Site-wide head tags** from the plugin's `head` option: a title template (`'%s · My site'`), and with `site`, the canonical URL and social cards. A tag the page sets itself wins.
- **A document**, for a page that isn't one: a page without `<html>` (or without a layout) gets a minimal document around it, so it's still a valid page.
- **In dev, Vite's client**, so editing a layout, a style or a stylesheet updates the browser.

## Inputs: a title, a description

A layout takes inputs like any component: the title, a description, the current path for navigation. Give them defaults so a page only sets what it needs.

```tscl
{{-- src/layouts/site.tscl --}}
<script lang="ts">
  const { title = 'My site', description = '', path = '/' } = defProps<{
    title?: string
    description?: string
    path?: string
  }>()
</script>

<head>
  <title>{{ title }}</title>
  @if (description) { <meta name="description" [content]="description" /> }
</head>
…
<nav>
  <a href="/docs" [aria-current]="path.startsWith('/docs') ? 'page' : false">Docs</a>
</nav>
```

`clarusjs check` checks what a page passes against these inputs, as for any component.

With [fragment navigation](/guide/fragment-navigation) and a `data-cl-swap` region, only that region changes on a navigation: a nav like this one outside it keeps the first page's `aria-current`. Put it inside the region, or swap the whole body ([Choosing what's swapped](/guide/fragment-navigation#choosing-whats-swapped)).

## Named slots: a sidebar, a hero

The page fills the default slot; named slots take other parts. A slot's own content is the fallback when the page leaves it empty.

```tscl
{{-- src/layouts/docs.tscl --}}
<body>
  <aside><slot name="sidebar"><nav>…the default menu…</nav></slot></aside>
  <main><slot /></main>
</body>

{{-- a page --}}
<docs>
  @slot('sidebar') { <nav>…this section's menu…</nav> }
  <h1>Getting started</h1>
</docs>
```

See [Slots](/guide/slots) for the rules.

## Tags in the head, from a page

A page can add tags to the `<head>` the layout renders without the layout knowing about them: put them in `<cl-head>`, anywhere in the page, and the server moves them there.

```tscl
<site-layout [title]="'Draft'">
  <cl-head><meta name="robots" content="noindex" /></cl-head>
  <h1>Not ready yet</h1>
</site-layout>
```

A page's tag wins over the layout's and the site's with the same key (the title, a `meta` name or property, the canonical link), wherever the layout puts its `<cl-head>`. That's the page file's own `<cl-head>`: one in a component the page uses counts as a layout's, and among those the last in the document wins.

## Styles

- **Site-wide CSS:** import a stylesheet in the layout (`@import '~/styles.css'`); every page using the layout gets it. It goes through Vite, so Tailwind, PostCSS and `url()`s work.
- **The layout's own markup:** a `<style scoped>` in the layout styles its header, footer and other elements.
- **The page's content:** a `<style scoped>` in the page reaches its content inside the layout too: the page's elements carry the page's scope class, even in the layout's slot.
- **A theme set before the first paint:** a `<script inline>` at the top of the layout's `<head>` ([Styles](/guide/styles)).

clarusjs links imported stylesheets before the first `</head>` in the page, so they hold back the first paint only when the layout that renders the document is the outermost one ([The document goes outermost](#the-document-goes-outermost)). More in [Styles for every page](/guide/styles#styles-for-every-page).

## Layouts inside layouts

A section's layout can wrap the site's: it adds what the section shares (a sidebar, a breadcrumb) and passes the rest on.

```tscl
{{-- src/layouts/docs.tscl --}}
@import siteLayout from './site.tscl'
<script lang="ts">
  const { title } = defProps<{ title: string }>()
</script>

<site-layout [title]="title + ' · Docs'">
  <div class="docs">
    <aside>…</aside>
    <article><slot /></article>
  </div>
</site-layout>
```

A page under `src/pages/docs/` uses the docs layout because it imports it, which keeps its layout visible in the page itself. To wrap a whole folder without each page importing it, use a folder layout.

## Folder layouts

A `+layout.tscl` in a folder of `src/pages` wraps every page in that folder and below it. A deeper folder's layout goes inside the outer one's. A page named like the folder counts as inside it: `admin.tscl` (the page `/admin`) gets `admin/+layout.tscl` too, as `admin/index.tscl` would, and as the folder's guards already apply to it {since=0.35.0}.

```text
src/pages/
├── +layout.tscl          wraps every page
├── index.tscl
└── admin/
    ├── +layout.tscl      wraps every /admin page, inside the one above
    ├── users.tscl
    └── sign-in.tscl      @layout none: neither of them
```

```tscl
{{-- src/pages/admin/+layout.tscl --}}
<script lang="ts">
  const { path = '' } = defProps<{ path?: string }>()
</script>
<div class="admin">
  <aside>
    <slot name="aside">
      <a href="/admin/users" [aria-current]="path === '/admin/users' ? 'page' : false">Users</a>
    </slot>
  </aside>
  <main><slot /></main>
</div>

{{-- src/pages/admin/users.tscl: only its content --}}
@slot('aside') { <a href="/admin/users/new">Add a user</a> }
<h1>Users</h1>
```

- **The page's content** goes to the innermost layout's default slot. A page's top-level `@slot('name') { }` fills the innermost layout that has a slot `name`: a page under `src/pages/docs/` can fill the root shell's `sidebar` and its folder layout's `crumbs`. A name none of its layouts has is a compile error at the fill, listing each layout's slots.
- **A folder layout fills the layouts around it** the same way: a top-level `@slot('sidebar') { }` in `src/pages/docs/+layout.tscl` goes to the innermost layout around it with a slot `sidebar` (the root shell, say), while its pages fill its own `crumbs`. When the page fills the same slot, the page's content wins. A name no layout around it has is a compile error at the fill. Its fills see its inputs (`path`, `params`, its loader's data), but can't forward the page's fill with a `<slot>` of the same name, and an island layout (one with a `<script>` of its own) can't have any. On this site, [/demos/layouts/section](/demos/layouts/section) does this: `src/pages/demos/layouts/section/+layout.tscl` fills the menu of the layout around it with its `path`, a page outside the section gets the menu's fallback, and [a page with its own menu](/demos/layouts/section/own) wins.
- **A layout's inputs** are `path` (the page's path, without the base or a trailing slash: `/guide/intro` for `/docs/guide/intro/` under `base: '/docs/'`, the same on a full load, a fragment and a client route {since=0.43.1}) and `params` (the route's, `{ step: '2' }` on `/tour/[step]`). Declare the ones it uses. A title per page goes in the page's `<cl-head><title>`, or the layout makes it from `params`.
- **`@layout none`** at the top of a page skips its folder and config layouts: a sign-in page that looks different from the rest of its folder. A layout never protects a page (a check in its `+layout.load.ts` doesn't run for such a page, or for endpoints): use a [guard](/guide/auth), and keep the sign-in page outside the guarded folder.
- **`+` files are never routes**, so `+layout.tscl` is never served as a page.
- **Its own data:** a `+layout.load.ts` next to it is its [loader](/guide/components#loading-data), like a component's `.load.ts`: `load({ params })` returns the layout's inputs, for every page it wraps, with that page's route params. It can't answer a request (`error(404)`, `redirect()`): a [`+guard.ts`](/guide/auth#guarding-a-folder) in the folder does that. It runs on every request for one of those pages, a [fragment navigation](/guide/fragment-navigation#choosing-whats-swapped)'s included, even when the layout is outside the swapped region. A layout loader doesn't run for [client routes](/guide/client-routes) yet: the build stops with a message naming the loader, so a layout above client routes takes its data from props or a store for now. Its stylesheets (`@import './admin.css'`) are linked on those pages too.
- **Both kinds work together:** a page can still import a layout of its own, inside its folder layouts.

This site's [client tour](/tour/1) is a folder layout: `src/pages/tour/+layout.tscl` renders the docs layout with each step's title, and the step pages only write their content. It works for [client routes](/guide/client-routes) too: the router renders the layout in the browser with the route's params.

A page with a `<script>` of its own (an island page) gets its folder and config layouts around the island: the layouts stay server HTML, and only the page's own markup ships as the island. Its content is inside the island, so it can't fill its layouts' named slots (`@slot('aside')`): put that content in the layout, or move the script into a component the page uses. In a [client route](/guide/client-routes), which renders its layouts in the browser, an island page can't have layouts yet; add `@layout none` or make the route static or server.

## Layouts in the config

For a layout chosen by route rather than by folder, name it in the plugin's options. Patterns are written as for [rendering modes](/guide/rendering-modes): `'/admin'` is that route, `'/admin/*'` is it and every route under it, `'/*'` is every route.

```ts
// vite.config.ts
clarusjs({
  layouts: [
    { layout: '/src/layouts/site.tscl', exclude: ['/embed/*'] }, // every route but the embeds
    { layout: '/src/layouts/admin.tscl', include: ['/admin/*'], exclude: ['/admin/sign-in'] },
  ],
})
```

Config layouts go outermost, in the order written, then folder layouts from `src/pages` down, then a layout the page imports. `include` defaults to every route; `exclude` wins over it. They get the same `path` and `params`.

### Rules

- **`layout` is a path from the app root**: `'/src/layouts/site.tscl'`. `'./src/layouts/site.tscl'` means the same; any other relative path (`'src/layouts/site.tscl'`, `'../shared/site.tscl'`) is an error when the config loads.
- **Every matching config entry applies**, nested in the order written. Unlike [rendering modes](/guide/rendering-modes), nothing picks the most specific pattern: a route under `/admin/*` above gets both `site.tscl` and `admin.tscl` (but `/admin/sign-in`, excluded from the second entry, gets only `site.tscl`). Patterns are matched against the page file's route, not the requested URL: the exclude above is for a page `src/pages/admin/sign-in.tscl`; if `src/pages/admin/[slug].tscl` served `/admin/sign-in`, its route is `/admin/[slug]`, and it would get both.
- **`@layout` takes only `none`.** `@layout other.tscl` is a compile error. A page can't skip one layout of several with it: leave the route out of that entry with `exclude`.
- **Named slot fills go to the innermost layout with that slot.** A page's top-level `@slot('aside') { }` fills the `aside` slot of the nearest layout that has one, folder or config layout alike; when two have it, the inner one gets it. A folder layout's own top-level fills go to the layouts around it by the same rule.
- **Components outside `src/pages` never get layouts**, whatever the config says. A page file's layouts are part of the file: another page that imports it as a component gets its layouts too, so put shared parts outside `src/pages`.

## The document goes outermost

Only one layout renders the document (`<!doctype html>`, `<html>`, `<head>`, `<body>`), and it must be the outermost one. Layouts nest config first, then folders, then the page's own import ([above](#layouts-in-the-config)), so a document layout inside another layout puts the outer one's markup before `<html>`.

::: warning
Don't wrap a layout that renders the document in another layout. When the dev server or a build starts, clarusjs warns once for each such pair of layouts, naming the layouts and the first page affected. In dev, a page that renders content before `<html>` for any other reason gets a warning too, once per route.
:::

Here a config layout wraps every page, and the folder layout inside it renders the document:

```ts
// vite.config.ts
clarusjs({ layouts: [{ layout: '/src/layouts/shell.tscl', include: ['/*'] }] })
```

```tscl
{{-- src/layouts/shell.tscl: wraps every page, outermost --}}
<script lang="ts">
  const { path = '' } = defProps<{ path?: string }>()
</script>
<div class="shell">
  <header><a href="/" [aria-current]="path === '/' ? 'page' : false">My site</a></header>
  <main><slot /></main>
</div>
```

```tscl
{{-- src/pages/+layout.tscl: inside it --}}
@import '~/styles.css'

<!doctype html>
<html lang="en">
  <head><title>My site</title></head>
  <body><slot /></body>
</html>
```

The page comes out with the header first:

```html
<!doctype html><div class="shell cl-c-shell-…">
<header>…</header>
<main>
<!doctype html>
<html lang="en">
<head><title>My site</title><link rel="stylesheet" href="/assets/css/src/styles-….css"></head>
<body>…
```

The page has an `<html>` tag, so clarusjs treats it as a whole document: it adds `<!doctype html>` in front and puts the stylesheet links before the first `</head>`, after the header. The browser starts the `<body>` at the first `<div>` and keeps everything after it there, the `<head>`'s links too. A stylesheet in the `<body>` doesn't hold back what comes before it, so:

- **The header paints unstyled** on the first load, in dev and in a build.
- **The rest of the page shows up late**, once those stylesheets load: a frame or more after the header, on every page load.
- **Cross-document view transitions are skipped:** a `@view-transition { navigation: auto; }` rule in those stylesheets is read too late.

Make the document layout the outermost one, and render the shared markup as a component inside its `<body>`. Remove the config entry, and:

```tscl
{{-- src/pages/+layout.tscl: the outermost layout --}}
@import '~/styles.css'
@import appShell from '~/layouts/shell.tscl'
<script lang="ts">
  const { path = '' } = defProps<{ path?: string }>()
</script>

<!doctype html>
<html lang="en">
  <head><title>My site</title></head>
  <body>
    <app-shell [path]="path"><slot /></app-shell>
  </body>
</html>
```

`shell.tscl` stays as it is: a config layout and a component take `path` the same way. This site's [client tour](/tour/1) does the same: `src/pages/tour/+layout.tscl` renders the docs layout as a component. Or move the shell's markup into `+layout.tscl` and delete `shell.tscl`.

The same holds for a page that imports a document layout (`<site-layout>` [above](#a-layout-and-a-page)) under a folder or config layout: they wrap it. Give that page `@layout none`, or keep the document in the outermost layout. For where a site-wide stylesheet goes, see [Styles for every page](/guide/styles#styles-for-every-page).

## Islands in a layout

A layout can contain islands: a theme toggle, a search box, a menu button. They ship on every page that uses the layout, so keep them small and give them an [attach mode](/guide/lazy-attach) (`attach="idle"`, `"visible"` or `"interaction"`) when they aren't needed right away. A layout itself has no `<script>` of its own in the usual case: a `<script>` would make the whole layout one island, with everything inside it.

### State in a page that renders the document {since=0.32.0}

A page with state is an island, and its island wraps everything the page renders. When the page renders the document, by wrapping its content in a layout component that renders `<html>` or by writing `<html>` itself, the island would wrap `<html>`. Browsers don't allow an element outside `<html>`, so the island loses its content and its events never fire. The build and `clarusjs check` warn about it at the page.

Move the state into a component inside `<body>`:

```tscl
{{-- src/components/click-counter.tscl --}}
<script lang="ts">
  let clicks = state(0)
</script>
<button (click)="clicks++">Clicked {{ clicks }} times</button>
```

```tscl
{{-- src/pages/demo.tscl: no state of its own, so not an island --}}
@import siteLayout from '~/layouts/site.tscl'
@import clickCounter from '~/components/click-counter.tscl'

<site-layout [title]="'Demo'">
  <click-counter />
</site-layout>
```

A [folder layout](#folder-layouts) works too: it wraps the page from outside, so the page's island sits inside `<body>`.

## Markdown pages

With `@clarusjs/content`, Markdown pages are rendered inside a layout you name once in the config; frontmatter can pick another per page, or none.

```ts
// vite.config.ts
clarusjs({ sources: [markdown({ layout: '/src/layouts/docs.tscl' })] })
```

```md
---
title: Release notes
layout: /src/layouts/plain.tscl
---
```

The page's `title`, `description` and route (`path`) are passed to the layout as inputs. Folder and config layouts wrap Markdown pages too, as they do `.tscl` pages: a Markdown page's own layout goes inside them, and a page with none gets only them. Frontmatter `layout: false` renders the page with no layout at all, like `@layout none`. See [Markdown pages](/docs-sites/markdown-pages).

## A theme

A layout can come from a package: this site's is [`@clarusjs/theme-docs`](/docs-sites/docs-theme), configured by inputs and extended through slots. [Writing a theme](/docs-sites/writing-a-theme) shows how to make one.
