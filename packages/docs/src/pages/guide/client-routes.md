---
title: "Client routes"
group: "Interactivity"
order: 7
description: "Routes rendered in the browser by a small router, with data from load() and navigation without reloads."
---

# Client routes

<p class="td-lead">A client route is rendered in the browser. Moving between client routes doesn't reload the page.</p>

```sh
clarusjs({ routes: { '/app/*': 'client' } })
```

## How it works

1. The first request returns a shell: the island loader, the router, and a table of the client routes. Its head is the page's own (title, description, `<html lang>`, and the social card from `site`), from the page rendered on the server with its `load()`, so a shared link shows the right card without JavaScript. The page renders on the server for this, so its template can't read browser globals such as `window` while rendering (use them in handlers or `[use]`), a failing `load()` makes the shell a 500, and a redirect from `load()` redirects it. A route under a [guard](/guide/auth#guarding-a-folder) is the exception: its shell has the site's head tags only, and neither renders the page nor runs its `load()`, which runs per request for its data instead.
1. The router loads the page's render module and its data, `<path>/__data.json` (with the page's query, for a guarded route's `load()` that reads `url.searchParams` {since=0.43.1}), and renders the page. This first render is the page's load, not a navigation: focus stays at the start of the page, the title isn't announced again, and a link's `#hash` is scrolled to once the page is in.
1. Clicks to other client routes are handled by the router through the Navigation API, without a reload. Browsers without it load each page normally. So does a click after a new deploy {since=0.43.0}: the page's data comes from the new build, which the open page's code may not read, so the router loads that page normally instead of rendering it.

Islands on a client page attach as usual. The router sets each page's title, `<html>` attributes and viewport (its own, from its `<cl-head>` or layout, else the site's). Moving between client routes replaces the whole body, except elements marked `data-cl-persist="key"` {since=0.43.0}: as in a [fragment swap](/guide/fragment-navigation#keeping-elements), the one on the page moves into the new page in place of the one with the same key, its state and islands kept. Unlike a fragment swap, an island in it keeps the props it attached with. Other state that has to outlive a client page change belongs in a [store](/guide/state) or the URL. A client route's data comes from its `load()`, run at build time like a static route's, so client routes work on any static host. A client route under a [guard](/guide/auth#guarding-a-folder) is the exception: its data is answered per request by the server, after the guard. Its `load()` may call `status(404)` (or another error status), and the data is answered with it, so the router shows the site's page for that status (`src/pages/403.tscl` for a guard's `error(403)`), else its 500 page {since=0.43.1}; data the browser can't take (a function, a class instance) is a 500, reported to `handleError()`, with no detail sent.

## What ships

A client page sends its template, and the data it imports, to the browser: that's how it renders there. Keep secrets in `load()`, which never ships, and prefer static routes for content pages: they ship no JavaScript at all.

::: tip Try it
The [client tour](/tour/1) is three client routes on this site. Click through it: the page never reloads.
:::
