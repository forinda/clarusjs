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

In `vite dev`, each page gets a small **cl** button (drag it anywhere; it stays there). It, or **Alt+Shift+D**, opens a drawer:

- **Components:** the components and islands on the page, nested as they are rendered. Islands show their attach mode and status (waiting, ready or error).
- **Selected component:** its file (with **Open in editor**). For an island, also its props, its server state, its live state (read-only) and its size in the last build.
- **Pick:** hover the page to see which component rendered an element, click to select it, Alt-click to open its file in your editor, Escape to stop.

The tree is read from the page's own HTML. A component whose root element is another component's shows as one of them, and slot content passed to a static component shows under that component. An island that failed to load shows as waiting: the console has the error.

More is coming: see [#1647](https://github.com/forinda/clarusjs/issues/1647).
