---
title: "Fragment navigation"
group: "Interactivity"
order: 6
description: "Move between server-rendered pages without reloading: swap the page region, keep persisted elements, attach new islands."
---

# Fragment navigation

<p class="td-lead">With fragment navigation on, moving between pages swaps the changed part of the page instead of reloading it. Every page is still a complete HTML page that works without JavaScript.</p>

```sh
clarusjs({ fragments: true })
```

## How it works

1. The build writes each page's fragment next to it: `guide/lists/index.frag.html` holds the page's title, its head tags with a key (its description, canonical link and `og:*` tags), its head's stylesheets and `<style>`s (a `<cl-head>`'s too {since=0.43.1}; a `<style>` the page brought leaves with it) and its swap region. A script in the page's `<head>` (a `<cl-head><script src>` too) isn't in it: it runs on a full load only, so a script the page needs on every arrival goes in the region (`<script inline>`, below) or in an island. Server routes serve theirs from the handler.
1. A small script (about 2.8 KB gzip) handles clicks to other pages on the site: it fetches the fragment, swaps the region, updates the title and the page's language and attaches the page's islands. The islands that attach right away start loading as soon as the fragment arrives, while its stylesheets load and `beforeSwap` hooks run; the swap never waits for them. A built site's fragments, server routes' too, list every module those islands import, so they all load at once instead of one import level at a time {since=0.41.0}.
1. The new page's stylesheets keep its order: one not loaded yet goes before the next one the page links, so the cascade is the same as on a normal load. The stylesheet with the components' styles of the page you leave is turned off (and on again when you come back), so its rules never reorder the new page's {since=0.38.0}; other stylesheets already loaded stay on, including those the new page doesn't link.
1. The head's `<meta name>` and `<meta property>` tags (the description, `og:*`, `twitter:*`…) and its canonical link become the new page's {since=0.38.0}, so a share sheet, an extension or analytics reading them sees the page you're on; one the new page doesn't set goes. The viewport and the build id stay, and so do `<base>` and `<meta http-equiv>`: the first page's.
1. Only the region, the title, those head tags and `<html>`'s `lang` and `dir` change: its other attributes (a theme class, say) stay the first page's. A `<script inline>` in the region runs on every arrival {since=0.35.0}, by a load or a swap (Back included), as an embed's script expects: in order, once the old region is gone, with a `<script src>` loaded before the script after it. A data script (`type="application/json"`) stays data. A script inside a `<noscript>` never runs, nor does a `nomodule` one, and a script inside a kept `data-cl-persist` element doesn't run again. On a page whose policy uses a nonce, only a script carrying that same nonce runs. A nonce is new for each response, so a fragment rendered per request carries another one, and its scripts don't run. Under a CSP with hashes, a script the first page's policy doesn't list is refused after a swap: keep per-page behaviour in an island, which attaches on every arrival.
1. Back and forward work as usual. A page with no fragment to swap in (a file, a client route, a missing page, a redirect) loads normally: a guard's redirect, even to another origin such as a sign-in provider, is followed once, by that load, never by the navigator's own request, and so does the page when anything fails (reported to [`onNavigateError()`](/reference/navigation#onnavigateerror)). Offline, the visitor stays on the page they were on (with what they typed in it) and the link works again once they are back online.
1. A form that posts (`method="post"`) loads its answer as the browser does, with a full page load, so islands and persisted elements start again, and the page opens at the top. Only links and `get` forms are swapped. The form is never sent twice: the navigator doesn't resend it to make a fragment of the answer. A `get` form is a navigation like a link's.
1. A link marked `data-cl-reload` or `rel="external"`, and a link to a file (an extension other than `.html`: a feed, a PDF), load as the browser loads them, with no fragment request first {since=0.35.0}. Mark links to another app on the same origin `data-cl-reload`. The same goes for [client routes](/guide/client-routes).
1. A tab opened before a deploy loads the next page normally rather than swapping it in: built pages and fragments carry the build's id (`<meta name="cl-build">`), and a fragment from another build would mix that build's code with the old one's.

## Choosing what's swapped

Mark the region with `data-cl-swap`; without one, the whole `<body>` is swapped. This site swaps the body, so the sidebar and the header follow the page.

A body swap keeps each top-level part of the body that the new page has exactly as it is {since=0.43.0}: the same element stays, with its scroll position. Focus still moves to the new page as on any navigation (its `autofocus` field, else its heading), and an `autofocus` field in a kept part doesn't take it. A part that differs at all is replaced, and a sidebar that marks the current page's link always differs. So is a part holding a script or an island, even unchanged: equal markup doesn't say its script ran, and an island in it would see the next page's [per-page stores](/guide/stores) reset under it. To keep one, put `data-cl-swap` on `<main>` instead, or mark the part `data-cl-persist` (below).

```tscl
<body>
  <header>…</header>
  <main data-cl-swap>…</main>
</body>
```

Nothing outside the region changes on a navigation: it keeps what the first page rendered. That's right for a logo or a search box, but not for what depends on the page. A layout's active link (`aria-current`), its `path`-driven text and its loader's data all stay at the first page's values. Put those inside the region, or swap the whole body. The server still renders the whole page for a fragment, layouts outside the region included, so every loader of the page and its layouts runs on each navigation, as on a full load: keep a slow one cheap with a cache of its own (one keyed by what it reads), as its data is thrown away with the rest of what's outside the region. With a region, the server warns once when a page has `aria-current` outside it.

## Keeping elements

An element marked `data-cl-persist="key"` is kept across swaps: the one already on the page moves into the new page, in place of the new page's element with the same key. Its state, and any island in it, stay as they are; an island in it takes the props the new page rendered it with, in place, state kept {since=0.35.0}, so a layout's `<badge data-cl-persist="badge" [label]="title" />` follows the page. In browsers with `moveBefore()` (Chromium) it never leaves the page while it moves, so an iframe isn't reloaded and an open modal dialog stays modal; elsewhere it moves the usual way, and both reset. A kept element crosses sign-in and sign-out too: put who it's for in the key (`data-cl-persist="account-{{ user?.id ?? 'anon' }}"`), or sign out with a full page load. The new page's spot may be empty (`<div data-cl-persist="player"></div>`): the kept element keeps its components' styles even when the new page renders none of them {since=0.43.1}. Give each kept element its own key: when a page has a key twice, the element already on the page goes to the first, and the second is the new page's own.

```tscl
<span data-cl-persist="theme"><theme-toggle /></span>
```

It can go on a component's tag too. On an island, it marks the island itself, so it moves with its wiring; on a component without JavaScript, it lands on the root element.

```tscl
<ui-toast-region data-cl-persist="toasts" />
```

::: tip
This site uses fragment navigation. Change the theme, then follow a link in the sidebar: the page changes without a reload, and the theme toggle is the same element it was.
:::
