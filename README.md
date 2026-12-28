<p align="center">
  <img src="docs/assets/logo.svg" width="120" height="120" alt="clarusjs logo">
</p>

<h1 align="center">clarusjs</h1>

<p align="center"><strong>Clear, compiled views.</strong></p>

<p align="center">Pronounced <strong>KLAIR-us</strong> (/ˈklɛər.əs/), from the Latin <em>clarus</em>, “clear, bright”.</p>

<p align="center"><a href="https://clarusjs.com">Documentation</a> · <a href="https://clarusjs.com/guide/getting-started">Getting started</a> · <a href="https://ui.clarusjs.com">UI components</a> · <a href="https://www.npmjs.com/package/clarusjs">npm</a></p>

<p align="center"><a href="https://www.npmjs.com/package/clarusjs"><img src="https://img.shields.io/npm/dm/clarusjs?label=downloads%2Fmonth" alt="clarusjs monthly downloads on npm"></a> <a href="https://www.npmjs.com/package/clarusjs"><img src="https://img.shields.io/npm/v/clarusjs" alt="clarusjs version on npm"></a> <img src="https://img.shields.io/node/v/clarusjs" alt="Node.js versions clarusjs supports"> <a href="LICENSE"><img src="https://img.shields.io/npm/l/clarusjs" alt="License: MIT"></a></p>

Write components once in a familiar template language. clarusjs compiles them to plain server HTML, and ships
JavaScript only for the parts that are actually interactive. Static sites, server rendering and client apps share one
component model, and you can always see where each line runs.

> Status: **0.x, with stable syntax, heading for 1.0.** The template syntax and the script form (`defProps()`, `defModel()`, `defEvents()`, `defContext()`) are stable: changes to them are additive, or come with `clarusjs migrate` and a deprecation that lasts at least one minor version, marked **Breaking** in the changelog. Next is **1.0**, which extends that promise to the rest of the public API: the Vite plugin's options, the documented exports, the CLI and the HTML contract. Until then those can still change between minor versions, each change marked in the changelog. Every documented export is already marked `@stability stable`, the one exception being the compiler's component and icon helpers: 1.0 is the first stable release, so what works ships stable, and experimental is for what comes after it ([stability](https://clarusjs.com/guide/stability)). Runtime internals and anything marked `@internal` stay free to change. What 1.0 needs: [#1043](https://github.com/forinda/clarusjs/issues/1043). The design lives in [docs/architecture.md](docs/architecture.md).

## The name

**clarus** is Latin for *clear, bright, plain to see* (***clārus***). Clarity is the promise: templates that are clear
to read, output that is clear to follow, and no guessing about whether code runs on the server, at build time or in
the browser. The logo spells **TSCL**, the `.tscl` file extension: a clear cut stone, flat along a **T**, struck by an
**S**-shaped lightning bolt, with **C** and **L** down the stem. Clear HTML all the way through, and a spark of
interactivity only where a page needs one. **.js** because it is, in the end, just JavaScript you can open and read.

## Principles

From [the Zen of Clarus](https://clarusjs.com/guide/zen), the 14 lines behind every change:

- **Clear beats clever.** Templates read like the HTML they make; the compiled output stays readable.
- **HTML first; JavaScript earns its place.** A component with no state ships nothing.
- **Small is a feature.** Size budgets are tests.
- **Errors say where.** Every error names its `file.tscl:line:col`.
- **Stable syntax is a promise.** Changes add, or come with `clarusjs migrate` and a deprecation first.

## What it looks like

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

Components in `src/components/` are used by their kebab-case name, with no import, and their props are type-checked:
`[start]="'one'"` is an error at its line and column. A component without `<script>` is HTML only, forever, at zero JavaScript cost. A component with state is rendered on
the server and then *attached* in the browser: no re-render and no hydration mismatches.

## Quickstart

```sh
pnpm install
pnpm test       # compiler, runtime and an end-to-end test against a real Vite dev server
pnpm dev        # serves examples/counter
```

## Docs

The docs site, [clarusjs.com](https://clarusjs.com), lives in [`packages/docs`](packages/docs) and is built with clarusjs itself. Run it with `pnpm docs:dev`.
It doubles as the end-to-end test of the framework: `pnpm docs:test` builds it and checks it in a real browser.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, tests and changesets, and [AGENTS.md](AGENTS.md) for the layout and
the rules the code follows. Report security problems privately as described in [SECURITY.md](SECURITY.md).
Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).
What's planned after 1.0 is in [ROADMAP.md](ROADMAP.md).

## License

[MIT](LICENSE)
