---
title: "Islands"
group: "Interactivity"
order: 1
description: "Interactive components that attach to server HTML, and what ships to the browser."
---

# Islands

<p class="td-lead">A component with a <code>&lt;script&gt;</code> is interactive: an island. It is rendered to HTML on the server like everything else, then <em>attached</em> in the browser: its event handlers and updates are wired to the HTML that is already there. Nothing re-renders.</p>

```tscl :playground
<script>
  let count = state(0)
</script>

<button (click)="count++">Clicked {{ count }} times</button>
```

## What ships to the browser

- A small loader, only on pages that have islands.
- One chunk per interactive component, with just its `attach` function.
- Nothing for components without a script, and nothing for the page itself.

This page's text and layout ship no JavaScript. It loads two kinds of island: the theme toggle in the header, and the copy buttons on code samples, which use `attach="interaction"` so their code only loads when you click one.

::: info
In the HTML, an island is a `<cl-island>` element that names its chunk and props, and its reactive text sits between `<!--[0-->` markers. View the source of the home page to see it.
:::

## Cleaning up

What an island starts in the browser (a timer, a listener, a subscription) stops when the island leaves the page: register it with `onDispose`, return a cleanup from an `effect()` or a `[use]`. [When cleanups run](/reference/runtime#when-cleanups-run) lists each one and when it runs.

## Editing an island

In `vite dev`, saving an island's file swaps it in place: the dev server renders the page again, the island gets its new HTML and code, and its state carries over by name. A counter at 5 is still at 5 with its new template, and islands inside it keep theirs too. A state renamed or added in the edit starts from its initial value.

An edit the swap can't follow, such as one that adds or removes copies of the island on the page, reloads the page.

A change that only the server sees, such as a page, a layout, a component without a `<script>`, a `.load.ts` file or a Markdown page, renders the page again and updates it in place. Only what changed is touched: the scroll position, focus, text typed into fields, open `<details>` and the state of every island stay. An island whose markup or props changed is replaced, its state carried over as above. The console logs `[clarusjs] updated in place` (at the debug level).

The page reloads instead when the update can't follow: on a [client route](/guide/client-routes), when the page now redirects or answers with another status (a guard, a page created or broken), when a `<script>` that runs was added or changed, when a component or a `+layout.tscl` is added or removed once an island is loaded (it may compile differently), or when an island fails to attach. The console says why (`[clarusjs] reloading: …`). Updates in place work best when a page renders the same way twice: a random id or a timestamp in the markup or in an island's props replaces that part on every edit. The update fetches the page with `GET`, so a page that shows the result of a form post shows the `GET` page after an edit. To always reload, run `localStorage.setItem('clarusjs:full-reload', '1')` in the browser's console (`removeItem` to go back). None of this is in a build.
