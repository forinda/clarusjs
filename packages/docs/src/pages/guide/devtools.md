---
title: "Devtools"
group: "Tooling"
order: 6
description: "@clarusjs/devtools in vite dev: the page's components and islands, every route, an endpoint request runner, request traces and clarusjs check."
---

# Devtools {since=0.31.0}

<p class="td-lead">While <code>vite dev</code> runs, <code>@clarusjs/devtools</code> puts a panel beside your page. It shows which components rendered the page and which of them are islands, every route and where its parts run, and what the dev server did for each request. It also runs requests against your endpoints and shows <code>clarusjs check</code>'s findings. Nothing of it reaches a build.</p>

## Set up

Add the package to the project:

```sh
pnpm add -D @clarusjs/devtools
```

Add its plugin to `vite.config.ts`, after `clarusjs()`:

```ts
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import { clarusjsDevtools } from '@clarusjs/devtools'

export default defineConfig({ plugins: [clarusjs(), clarusjsDevtools()] })
```

It takes no options. The plugin runs only with the dev server (`apply: 'serve'`), so `vite build` and `vite preview` leave it out.

### With Vite DevTools

If your app also runs [Vite DevTools](https://github.com/vitejs/devtools) (the dock other tools such as Vue DevTools register into), clarusjs shows up as an entry in that dock instead of a button of its own. Turn the dock on in `vite.config.ts`:

```ts
export default defineConfig({
  devtools: { enabled: true },
  plugins: [clarusjs(), clarusjsDevtools()],
})
```

The entry opens the same panel, and Vite DevTools' own shortcut (Shift+Alt+D) opens the dock.

## Open the panel

In `vite dev`, each page gets a small **cl** button in a corner. Click it, or press **Alt+Shift+D**, to open the panel in a window over the page; do the same, or its **×**, to close it. Drag the button anywhere: it stays where you left it, in every page. Move the window by its title bar and stretch it from any edge or corner; it keeps its place and size too. **S**, **M** and **L** in the title bar set its text size (small by default). Icons and controls grow with the text. The title bar names the tab shown.

The tabs run down the left edge: **Page**, **Routes**, **Requests**, **Diagnostics**, **Head and SEO** and **Plugins**, with **Settings** at the foot. Each has a search field that filters its list. In a window 640 px wide or more, the list and the selected item sit side by side, and each scrolls on its own. In a narrower one, the item takes the list's place, and **Back** returns to the list. Each list is one Tab stop: ↑ and ↓ move between its rows, and Home and End jump to the first and last. A page reload keeps the tab shown and the route selected, for that browser tab.

## Page: components and islands

The Page tab shows the components on the page, nested as they rendered. Islands also show how they attach (`idle`, `visible` or `interaction`) and their status: waiting, ready or error. A bar over the list shows how many of them are islands and how many are static.

Select a component to see:

- its file, with **Open in editor**;
- **Highlight on the page**, which outlines it for a moment, and for an island **Copy props**;
- for an island, **why it is one**: the first thing in it that needs the browser (a `state()`, an event binding, a `[use]`…), with its line ([Islands](/guide/islands));
- an island's props, the state the server sent, its live state (read-only), and its size in the last build.

**Pick an element** lets you find a component on the page. Hover the page to see which component rendered the element under the pointer, click to select it in the tree, and Alt-click to open its file. Escape stops picking.

The tree is read from the page's own HTML. So a component whose root element is another component's shows as one of them, and content passed to a stateless component's slot shows under that component. An island that failed to load stays "waiting": the browser's console has the error.

**Open in editor** uses Vite's own: it opens the editor Vite finds, or the one set in the `LAUNCH_EDITOR` environment variable.

## Routes: every page and endpoint

The Routes tab lists every page and endpoint, by path (`/page-4` before `/page-39`). **All**, **Pages** and **Endpoints** above the list show one kind, each with its count, and the search looks within the kind you chose. For each route, it shows the render mode ([Rendering modes](/guide/rendering-modes)), the layouts and guards that apply, the loaders, the islands it may ship, and where each part runs. The list updates when you add or remove a page.

To open a route, pick a path in **Path** and press **Go**. A route with params lists the paths from its `entries()`, and you can type any other one.

### Run a request

Select an endpoint to send it a request from the panel. Choose the method, then fill in the params, query, headers and a body. They start out filled from the endpoint's `defineHandler()` schemas ([API routes](/guide/api-routes)).

The body is **JSON** or a **Form**. An endpoint whose handler takes [files](/reference/server#files) opens on the form, with a file picker for each file field and its schema's other fields as text. An optional field starts unticked and isn't sent until you tick it; an object's fields are dotted names (`account.email`), as the server nests them. Any endpoint can be sent a form, and you can add or remove fields. It goes as `multipart/form-data`: the browser writes the content type. Text fields are kept with the request; files are picked again after a reload.

**Stacked** puts the answer under the request, and **Side by side** next to it once the panel is wide enough for both.

The answer shows:

- the status and the time it took;
- who answered (`handle()`, a guard or the endpoint) and each step's time;
- the response headers and body: **Raw** shows the text, and **Preview** shows it by its type (JSON as a tree to fold, HTML rendered with its scripts off, images, audio and video played, and other files by type and size, with **Download**);
- for a 400 from a schema, each issue by its path.

The last request you sent is kept for each endpoint and method, so it's there when you come back. **Copy as fetch** copies it as a `fetch()` call to paste into code or the browser's console (a form as the `FormData` it builds), and the **curl** tab as a command.

## Requests: what the dev server did

The Requests tab lists the dev server's last 200 requests, newest first. Each shows its status and who answered it: `handle()`, a guard, the cross-site check (`csrf`), a `load()`, an endpoint or the page's render. **All**, **2xx**, **3xx**, **4xx** and **5xx** show the requests of one status class, with a count each. Select one to see each step it went through and its time.

The same comes with every response in `vite dev`, so the browser's own Network panel shows it too:

- `x-clarusjs-answered-by` names who answered;
- `Server-Timing` holds each step and its time, shown in the request's Timing tab.

## Diagnostics: clarusjs check

The Diagnostics tab runs [`clarusjs check`](/guide/type-checking) on the project when you press **Run check**. It lists each error and warning, and clicking one opens its file at its line. Once it has run, it runs again after each file you save; turn **Re-run on save** off to stop that. It checks your templates and scripts; clashes between plugins (a key two of them provide) are not on this tab: run `clarusjs check` in a terminal, or see the error the dev server (or, for a browser key, the page) throws.

## Plugins: what each one registered {since=0.34.0}

Each clarusjs plugin in the project: its deployment adapter, the build steps it hooks, the options it extends, the keys it [provides](/reference/plugins#provide) at each point (`app` on the server, `useLocals()`, `app` in the browser) and the variables of its [env contract](/reference/env), each **set**, **missing** or **invalid** with what it should be. Never a value: the dev server sends keys and states only, and shows a problem only for clarusjs's own validators (a `custom()` or another library's message may quote the value). A browser module is named, not run on the dev server. **Refresh** reads them again.

A plugin with its own [devtools panel](/reference/plugins#devtools-panels) has a button on its card that opens the panel in a frame. With Vite DevTools, the panel is also a dock entry of its own.

## Settings

**Text size** is the window's **S**, **M** and **L**, kept in step with them. With Vite DevTools, where the panel has no title bar, it's the place to set it. **Highlight components on hover** turns off the outline a row of the Page tab's list draws on the page as you hover it.

## In production

Nothing. The plugin only serves the panel and its script from the dev server, at `/__clarusjs/devtools/`. A built site has no button, no panel and none of its code.

The `x-clarusjs-answered-by` and `Server-Timing` headers are dev-only too.

## See also

- [Performance](/guide/performance): `clarusjs explain` for what a built route ships.
- [Editor setup](/guide/editor): the same diagnostics as you type.
- [API routes](/guide/api-routes#openapi-and-devtools): the endpoint list the Routes tab reads, as OpenAPI.
