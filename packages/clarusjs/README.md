<p align="center">
  <img src="https://raw.githubusercontent.com/forinda/clarusjs/main/docs/assets/logo.svg" width="96" height="96" alt="clarusjs logo">
</p>

<h1 align="center">clarusjs</h1>

<p align="center"><strong>Clear, compiled views.</strong></p>

<p align="center">Pronounced <strong>KLAIR-us</strong> (/ˈklɛər.əs/), from the Latin <em>clarus</em>, “clear, bright”.</p>

<p align="center"><a href="https://clarusjs.com">Documentation</a> · <a href="https://clarusjs.com/guide/getting-started">Getting started</a> · <a href="https://ui.clarusjs.com">UI components</a> · <a href="https://www.npmjs.com/package/clarusjs">npm</a></p>

<p align="center"><a href="https://www.npmjs.com/package/clarusjs"><img src="https://img.shields.io/npm/dm/clarusjs?label=downloads%2Fmonth" alt="clarusjs monthly downloads on npm"></a> <a href="https://www.npmjs.com/package/clarusjs"><img src="https://img.shields.io/npm/v/clarusjs" alt="clarusjs version on npm"></a> <img src="https://img.shields.io/node/v/clarusjs" alt="Node.js versions clarusjs supports"> <a href="https://github.com/forinda/clarusjs/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/clarusjs" alt="License: MIT"></a></p>

Write components in a familiar template language. clarusjs compiles them to plain server HTML and ships JavaScript
only for the parts that are interactive. Static sites, server rendering and client apps share one component model,
and you can always see where each line runs.

## Principles

From [the Zen of Clarus](https://clarusjs.com/guide/zen), the 14 lines behind every change:

- **Clear beats clever.** Templates read like the HTML they make; the compiled output stays readable.
- **HTML first; JavaScript earns its place.** A component with no state ships nothing.
- **Small is a feature.** Size budgets are tests.
- **Errors say where.** Every error names its `file.tscl:line:col`.
- **Stable syntax is a promise.** Changes add, or come with `clarusjs migrate` and a deprecation first.

## Install

```sh
pnpm add clarusjs
pnpm add -D vite
```

## Use

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'

export default defineConfig({ plugins: [clarusjs()] })
```

```tscl
{{-- src/components/click-counter.tscl --}}
<script lang="ts">
  const { start = 0 } = defProps<{ start?: number }>()
  let count = state(start)
  const double = derived(() => count * 2)
  function add() { count++ }
</script>

<button (click)="add()">Clicked {{ count }} times (double: {{ double }})</button>
```

```tscl
{{-- src/pages/index.tscl --}}
<h1>Hello</h1>
<click-counter [start]="1" />
```

- `vite` serves `src/pages/**/*.tscl` as routes, rendered on the server.
- Components in `src/components/` are used by their kebab-case name, without an import. Their props are type-checked
  (`clarusjs check`, and in the editor).
- `vite build` writes a static site to `dist/client/`: one HTML file per page, plus JavaScript only for components
  with a `<script>` (the counter above). The `<h1>` ships no JavaScript at all.

## Links

- Repository and design: [github.com/forinda/clarusjs](https://github.com/forinda/clarusjs)
- UI components to copy: [ui.clarusjs.com](https://ui.clarusjs.com)
- What's planned: [ROADMAP.md](https://github.com/forinda/clarusjs/blob/main/ROADMAP.md)
- Contributing: [CONTRIBUTING.md](https://github.com/forinda/clarusjs/blob/main/CONTRIBUTING.md)
- Security: [SECURITY.md](https://github.com/forinda/clarusjs/blob/main/SECURITY.md)
- License: MIT
