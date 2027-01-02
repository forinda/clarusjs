<p align="center">
  <img src="https://raw.githubusercontent.com/forinda/clarusjs/main/docs/assets/logo.svg" width="96" height="96" alt="clarusjs logo">
</p>

<h1 align="center">@clarusjs/devtools</h1>

<p align="center"><strong>See what every part of your clarusjs page is, where it runs, and what it ships.</strong></p>

<p align="center"><a href="https://clarusjs.com/guide/devtools">Guide</a> · <a href="https://clarusjs.com">clarusjs</a> · <a href="https://github.com/forinda/clarusjs/issues/1647">Roadmap</a></p>

<p align="center"><a href="https://www.npmjs.com/package/@clarusjs/devtools"><img src="https://img.shields.io/npm/v/%40clarusjs%2Fdevtools" alt="@clarusjs/devtools version on npm"></a> <a href="https://www.npmjs.com/package/@clarusjs/devtools"><img src="https://img.shields.io/npm/dm/%40clarusjs%2Fdevtools?label=downloads%2Fmonth" alt="@clarusjs/devtools monthly downloads on npm"></a> <img src="https://img.shields.io/npm/l/%40clarusjs%2Fdevtools" alt="License: MIT"></p>

<p align="center">
  <img src="https://raw.githubusercontent.com/forinda/clarusjs/main/docs/assets/readme/devtools-page.png" width="820" alt="The devtools panel beside a page: the component tree with island badges, and the selected island's file, why it is an island, its props, server state and live state">
</p>

Devtools for clarusjs apps while `vite dev` runs. **Nothing of it reaches a build.**

## Install

```sh
pnpm add -D @clarusjs/devtools
```

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import { clarusjsDevtools } from '@clarusjs/devtools'

export default defineConfig({ plugins: [clarusjs(), clarusjsDevtools()] })
```

Run `vite dev`. Each page gets a small button with the clarusjs logo in its corner (drag it anywhere; it stays there).
Click it, or press **Alt+Shift+D**, to open the panel in a window over the page: move it by its title bar, stretch it from any edge or corner, and set its text size with **S**, **M** or **L**.

## Page

The components and islands on the page, nested as they're rendered.

- **Badges:** static or island, and for an island its attach mode and status (waiting, ready or error).
- **Select one** for its file, with **Open in editor**.
- **For an island:** why it is one (the first thing in it that needs the browser, with its line), its props, its
  server state, its live state (read-only) and its size in the last build.
- **Pick:** hover the page to see which component rendered an element. Click to select it, Alt-click to open its
  file, Escape to stop.

## Routes

<img align="right" src="https://raw.githubusercontent.com/forinda/clarusjs/main/docs/assets/readme/devtools-routes.png" width="300" alt="The Routes tab: an endpoint selected, its file, where it runs, and a request sent with its 200 answer">

Every page and endpoint, with its render mode, layouts, guards, loaders, the islands it may ship, and where each part
runs.

- **Go to a page:** pick a path (filled from the page's `entries()`, or typed) and press **Go**.
- **Run an endpoint:** the method, params, query, headers and JSON body are prefilled from its `defineHandler()`
  schemas.
- **Read the answer:** status, time, who answered, each step, headers and body. A 400 lists its issues by path.
- **Copy as fetch** copies the request as code. The last one sent is kept per endpoint.

The list updates when you add or remove a page.

<br clear="right">

## Requests

The dev server's last 200 requests, newest first, each with its status and who answered it: `handle()`, a guard, a
`load()`, an endpoint or the render. Select one for each step and its time.

Every response in `vite dev` also carries `x-clarusjs-answered-by` and a `Server-Timing` header, so the browser's
Network panel shows the same.

## Diagnostics

`clarusjs check`'s errors and warnings for the project, each opening its file at its line. Once you've run it, it runs
again after each save.

## Head and SEO

The page's `<head>` as the server sent it (the layout's, the page's and the `head` option's tags, merged), checked the
way search engines and social sites read it: title (and its length), description, canonical, `og:image` (a full URL),
`og:title`, `lang`, `robots` and JSON-LD. Beside it, a preview of the page's search result and social card. It reads
the head again after a client navigation.

## With Vite DevTools

If your app also runs [Vite DevTools](https://github.com/vitejs/devtools) (the dock other tools such as Vue DevTools register into), clarusjs shows up as an entry in that dock instead of a button of its own:

```ts
// vite.config.ts
export default defineConfig({
  devtools: { enabled: true },
  plugins: [clarusjs(), clarusjsDevtools()],
})
```

Nothing else to set up. The entry opens the same panel, and Vite DevTools' own shortcut (Shift+Alt+D) opens the dock. Without Vite DevTools, you get the button and window as before.

The dock gets two entries:

- **clarusjs** opens the panel. After the Diagnostics tab runs, its icon shows the number of errors found, in red.
- **Pick a component** turns on the picker: hover the page to see which component each element belongs to, and click one to open the panel on it. Escape, or the button again, turns the picker off.

## Good to know

- The tree is read from the page's own HTML. A component whose root element is another component's shows as one of
  them, and slot content passed to a static component shows under that component.
- An island that failed to load shows as waiting: the console has the error.
- The panel is a small clarusjs app the dev server serves at `/__clarusjs/devtools/`.

More is coming: see [#1647](https://github.com/forinda/clarusjs/issues/1647).

## Versioning

This package is at 0.x on purpose, outside clarusjs's 1.0 promise: a minor version may change or remove an export, and its release notes say so. See [Stability](https://clarusjs.com/guide/stability#other-packages).
