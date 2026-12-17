# @clarusjs/devtools

Devtools for [clarusjs](https://clarusjs.com) apps while `vite dev` runs. Nothing of it reaches a build.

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

In `vite dev`, each page gets a small **cl** button (drag it anywhere; it stays there). It, or **Alt+Shift+D**, opens the devtools panel beside the page, with four tabs:

- **Page:** the components and islands on the page, nested as they are rendered. Islands show their attach mode and status (waiting, ready or error). Select one for its file (with **Open in editor**) and, for an island, why it is one (the first thing in it that needs the browser, with its line), its props, its server state, its live state (read-only) and its size in the last build. **Pick** lets you hover the page to see which component rendered an element, click to select it, Alt-click to open its file, Escape to stop.
- **Routes:** every page and endpoint, its render mode, layouts, guards, loaders and the islands it may ship, and where each part runs. Pick a path (filled from the page's `entries()`, or typed) and **Go** opens it. The list updates when you add or remove a page. Select an endpoint to run a request: the method, params, query, headers and a JSON body are prefilled from its `defineHandler()` schemas. The answer shows the status, time, who answered, each step, the headers, the body, and a 400's issues by path. The last request sent is kept per endpoint, and **Copy as fetch** copies it as code.
- **Requests:** the dev server's last 200 requests, newest first, each with its status and who answered it: `handle()`, a guard, a `load()`, an endpoint or the render. Select one for each step and its time. Every response in `vite dev` also carries `x-clarusjs-answered-by` and a `Server-Timing` header, so the browser's Network panel shows the same.
- **Diagnostics:** `clarusjs check`'s errors and warnings for the project, each opening its file at its line. It runs again after each save once you've run it.

The tree is read from the page's own HTML. A component whose root element is another component's shows as one of them, and slot content passed to a static component shows under that component. An island that failed to load shows as waiting: the console has the error.

The panel is a small clarusjs app served by the dev server at `/__clarusjs/devtools/`; nothing of it reaches your build.

More is coming: see [#1647](https://github.com/forinda/clarusjs/issues/1647).
