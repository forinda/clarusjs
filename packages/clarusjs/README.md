<p align="center">
  <img src="https://raw.githubusercontent.com/forinda/clarusjs/main/docs/assets/logo.svg" width="96" height="96" alt="clarusjs logo">
</p>

<h1 align="center">clarusjs</h1>

<p align="center"><strong>Clear, compiled views.</strong></p>

<p align="center">Pronounced <strong>KLAIR-us</strong> (/ˈklɛər.əs/), from the Latin <em>clarus</em>, “clear, bright”.</p>

<p align="center"><a href="https://clarusjs.com">Documentation</a> · <a href="https://clarusjs.com/guide/getting-started">Getting started</a> · <a href="https://www.npmjs.com/package/clarusjs">npm</a></p>

Write components in a familiar template language. clarusjs compiles them to plain server HTML and ships JavaScript
only for the parts that are interactive. Static sites, server rendering and client apps share one component model,
and you can always see where each line runs.

> Status: **0.x, with stable syntax, heading for 1.0.** The template syntax and the script form (`defProps()`, `defModel()`, `defEvents()`, `defContext()`) are stable: changes to them are additive, or come with `clarusjs migrate` and a deprecation that lasts at least one minor version, marked **Breaking** in the changelog. Next is **1.0**, which extends that promise to the rest of the public API: the Vite plugin's options, the documented exports, the CLI and the HTML contract. Until then those can still change between minor versions, each change marked in the changelog. Every documented export is already marked `@stability stable`, the one exception being the compiler's component and icon helpers: 1.0 is the first stable release, so what works ships stable, and experimental is for what comes after it ([stability](https://clarusjs.com/guide/stability)). Runtime internals and anything marked `@internal` stay free to change. What 1.0 needs: [#1043](https://github.com/forinda/clarusjs/issues/1043).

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
  function add() { count++ }
</script>

<button (click)="add()">Clicked {{ count }} times</button>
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
- Contributing: [CONTRIBUTING.md](https://github.com/forinda/clarusjs/blob/main/CONTRIBUTING.md)
- Security: [SECURITY.md](https://github.com/forinda/clarusjs/blob/main/SECURITY.md)
- License: MIT
