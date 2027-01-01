# Measured and rejected

Approaches that were tried or measured and set aside, with why. Read this before changing size budgets, bundling,
module resolution, formatting or the playground: if what you're about to try is here, the result is already known.
Revisit an entry only with a new reason (a new tool version, a changed constraint) and record what changed.

## Bundling and size

- **Stronger Oxc minify options** (#198). No change in output size: the default settings already do what the extra
  options would. Not worth the config.
- **A shared navigation-guard chunk** (#186). Splitting the guard into its own chunk saves about 200 bytes but costs a
  request on every page, because a page loads exactly one navigator anyway. Kept inline.
- **The h() brand check in `runtime/serialize.ts`** (#301). It took the browser runtime to 5,133 B gzip, over the 5 KB
  budget. The check moved to the server-only `toBrowser()` in `runtime/server.ts`; the browser never needs it, since
  `h()` output only exists on the server.
- **Removing whitespace between tags at build** (#309). Only safe when the CSS is known: between inline-block elements
  the space shows. `collapseWhitespace` collapses each run to one character instead. That keeps the docs site's HTML
  smaller than before it was formatted (2.72 MB against 2.84 MB), so removal would gain little.
- **A json-only filter for the scripts a client-route swap re-runs** (router budget 1.5 → 1.6 KB). Skipping
  `[type*=json]` by selector, without keeping a module's type, still came out at 1,540 B, over 1,536. It also fails
  open: any other data type (`text/plain`, a template) would run. The allowlist (no type, `module`, a JavaScript type)
  that keeps the type is 1,585 B; the budget went to 1,638.
- **One site budget for '/' and under a base** (#659). Built under `/docs/`, the fixture site ships 7,506 B gzip
  against 7,192 B at '/': the island that renders children also carries `baseUrl()` and `baseAttrs()` (314 B, most
  of it the `srcset` parser that adds the base to each candidate). Raising the '/' budget would hide growth on the
  sites most people build, so under a base got its own, 7.5 KB. Set aside: splitting `srcset` on commas instead of
  parsing it, estimated (not measured) at about 100 B saved, too little on its own, and wrong for URLs with commas.
  Raised by 32 B (7,712) for runtime hardening that had to reach the browser (prototype-safe decoding, signals that
  survive a throwing effect): the 3 B left could not hold either; the style-value check went server-only instead
  (about 157 B, or 10 B for a `;`/brace-only check, in the browser).
- **Drag and drop in 1 KB** (#684). `drag-drop.js` (pointer and keyboard dragging between zones, live announcements, a
  default status region for them) measured 1,438 B gzip; a tighter rewrite (one listener table) saved 15 B. Under 1 KB
  only by dropping the default announcer, so every app would have to add one to be accessible. It got its own budget,
  1.5 KB, and stays outside the package's index (like `resize-column.js`), so the 3 KB for the index is unchanged.
- **Counting clarusjs's runtime in a behaviour's size** (#687). `virtual-list.js` imports `effect` from
  `clarusjs/runtime`; bundled into the measurement it read 1,142 B, of which the signal code is every island's already.
  The size test now leaves `clarusjs` external: a behaviour's budget is what it adds to a page that has islands.
- **Virtual grid in 1 KB** (#688, #689). `virtual-grid.js` (rows and columns, WAI-ARIA grid keys, right to left)
  measured 1,058 B gzip. Tighter key handling (a delta table) came out larger; dropping the range dedupe (an `onRange`
  per scroll event) still left 1,025 B. Under 1 KB only by also dropping PageUp/PageDown. It got its own budget,
  1.25 KB, outside the index like drag-drop's.
- **Shipping the browser runtime with its comments** (`f6d35dfe` to 2026-12-10). The rest of `dist/` was built without
  comments; the runtime was compiled a second time with them (`tsconfig.runtime.json`) only so `/* @vite-ignore */`
  survived on its three computed dynamic imports (`loader.ts`, `router.ts`, `navigate.ts`): without it Vite's dev
  server warns "dynamic import cannot be analyzed" in an app that serves the file from outside `node_modules` (a
  workspace link). Now `scripts/build-package.mjs` builds it without comments and puts the marker back after
  `tsc`, failing the build when a file's count of `import(__rewriteRelativeImportExtension(` differs from the
  `import(/* @vite-ignore */` its source has. Apps bundle and minify the runtime, so no browser byte changes. The
  trade-off: someone stepping through `node_modules/clarusjs/dist/runtime` in a debugger sees no comments (the source
  on GitHub keeps them). Main went from 296,230 / 1,039,126 B to 267,906 / 966,758 B (tarball / unpacked); the
  budgets came down to 276 / 992 KB.

- **Size budgets measured with Vitest's NODE_ENV** (#1299, batch 14). Vitest sets `NODE_ENV=test`, and Vite then
  compiles `import.meta.env.DEV` as `true`, so `test/build.test.ts` measured development-only code as if it shipped:
  the dev freeze of state showed as +105 B gzip. The fixture builds now run with `NODE_ENV=production`, as `vite build`
  does for users; no existing figure changed (5,908 B either way), since no dev-only code reached the fixture before.

## Dev server

- **A body swap for the dev soft reload** (`router.swapIn` style: replace `<body>`, move unchanged islands across).
  About 40 lines against the morph's ~150, but it loses what a dev reload should keep: typed text, open `<details>` and
  `<dialog>`, inner scroll, media, focus (re-found by heuristic every time) and nodes scripts added (`#cl-live`, Vite's
  overlay). The in-place morph (`runtime/dev.ts`) keeps them with three-way attributes and the browser's dirty flags.
  idiomorph would do it too, but it's a dependency (not allowed) and more general than server HTML needs.
- **Minifying the dev-only scripts in the package** (`dist/runtime/dev.js`, `hot.js`, with Vite's `minify`). Measured
  on the soft reload: the package grows by 3,167 B tarball and 7,557 B unpacked instead of 3,276 and 11,578 B (both
  without comments). Not enough to fit the unpacked budget on its own, a step in the package build that no other file
  has, and the dev code people step through in their browser's debugger would be unreadable. Built without comments
  instead (as the whole runtime now is: see "Shipping the browser runtime with its comments").
- **Invalidating the SSR runner's modules before sending the soft reload.** Not needed: Vite's watcher invalidates the
  changed module and its importers in every module graph before any `hotUpdate` hook runs, and the runner fetches code
  again for invalidated modules. A test fetches the page the moment the event arrives, 20 times, with a slow plugin
  after clarusjs delaying Vite's own runner update.

## Reactivity

- **Proxy-based deep reactivity** (#970 review follow-up, branch `exp/proxy`). `state()` of an object or array as a deep
  proxy (per-key tracking, array and Map/Set methods) cost about 660 B gzip on the browser runtime (5,158 to 5,819 B:
  objects 319, arrays 146, Map/Set 168, unwrapping 25). It breaks what island state relies on: `structuredClone`
  throws on a proxy, and after `s = [...s, x]` the elements stay proxies, so unwrapping the top level isn't enough
  (#904). Identity breaks (`state(x).get() !== x`; `.find(o => o === obj)` misses), a derived's value becomes writable
  in place, and it fixes none of the scheduling bugs: an effect pushing to an array it read loops (push reads
  `length`). Vue's and Svelte's proxies show the same costs (about 1,000 lines each for arrays and collections).
  The compiler already turns every top-level read and write into `get()`/`set()`, which is what a proxy would detect.
  If in-place updates are ever wanted, rewrite `items.push(x)` to `items = [...items, x]` at compile time (the
  `mutationsOf` warning already writes that replacement), for no runtime bytes. A list of a signal's subscribers for
  debugging doesn't need a proxy either: a dev-only registry costs 0 production bytes.
- **Push-pull without the equality cutoff** (branch `exp/push-pull`, variant E). Marking everything downstream dirty
  on a write, with no "check" level, saves about 57 B gzip, but an unchanged derived (`count > 0`) then re-runs its
  `@if` and text effects on every change. Kept the cutoff: push-pull cost about 115 B with it.
- **Change descriptors on `set()` so `@for` skips its diff** (#839 C4, #1299). Planned as `state.set(next, { at: i })`
  read by `forBlock`, for about 80-120 B. Measured first in Chromium, 10,000 rows, one row edited (median of 25):
  4.4 ms per keystroke into `[(value)]="rows[$index].name"` and 3.2 ms per row toggle before; with path writes (#1299)
  plus a fast path in `forBlock` when the keys match the rows one for one (no copy of an array list, no duplicate-key
  `Set`, no key map, no reorder pass), 0.7 ms and 0.5 ms. What's left is one `keyOf` and one `Object.is` per row, so
  descriptors could save at most about 0.5 ms at 10,000 rows, for their bytes and a second argument on `set()` that
  every signal would carry. Not built; the benchmark is in the #1299 batch's PR.
- **A fast path for clearing a `@for`** (#1301 P8). When every row goes and none leaves with a transition, disposing
  the rows and then deleting their nodes in one `Range` instead of one by one cost 65 B gzip on a page with a `@for`.
  Clearing 10,000 rows took 51 to 58 ms against 56 to 58 ms without it (Chromium, three runs each): within noise,
  because disposing the rows' effects and handlers is most of the work, not removing nodes. Parsing the rows an update
  adds in one go (P10) did pay: 277 to 207 ms for 10,000 new rows, so that one shipped.
- **Keeping an effect's dependencies across runs** (#1301 P11, the audit's S3). An effect that reads what it read last
  run skipped re-adding itself to each source's set of readers (the previous run's map kept for the check). Node,
  median of five runs: one write to one effect 299 → 313 ns, a write to an effect of 10 dependencies 800 → 778 ns, a
  write through a derived 459 → 475 ns: within noise, so not shipped. Adding to a `Set` that already holds the effect
  is cheap; the run itself is most of the cost. The full version (versioned edges compared in order, as Preact's and
  alien-signals' are) was estimated at +40-80 B against 25 B of room, for a gain this measurement doesn't show. P11's
  other two items were in already: handlers' writes are one batch (#1299), and a write walks the readers' set without
  copying it.

## TypeScript in scripts

`<script lang="ts">` is parsed with acorn and `@sveltejs/acorn-typescript`, and its type-only syntax is turned to spaces,
so the compiler reads JavaScript with every position unchanged (errors stay located) and type checking reads the
original. Rejected:

- **Node's `module.stripTypeScriptTypes()`.** Same idea and output, no dependency, but Node only: the compiler also runs
  in the browser (the docs playground).
- **esbuild or oxc through Vite.** They transform rather than blank, so positions move: the compiler's errors and the
  checker's mappings would point at the wrong place, and `clarusjs check` doesn't run through Vite.
- **TypeScript in every script, no `lang`.** `request<string>('/a')` means two comparisons in JavaScript and a generic
  call in TypeScript (#432): an existing script could change meaning. `lang="ts"` is explicit, as in Vue and Svelte.
- **Supporting `enum`, `namespace` and parameter properties.** They need generated code, which stripping can't give;
  they're a located error, as in Node's type stripping.

## Module resolution

- **Vite's `resolve.tsconfigPaths`** (#210). It doesn't apply to `.tscl` files, so `~/` imports in components wouldn't
  resolve. The plugin resolves `~/` itself.
- **A `resolve.alias` string find for `~/`** (#210). A string `find` matches only the string itself or the string
  followed by `/`, so it can't express the prefix. A regular expression would work, but the plugin's own resolution
  already covers it.

## Formatting and linting

- **oxfmt for `.tscl`** (#303). oxfmt can't load third-party Prettier plugins yet; plugin support is on its roadmap.
  `.tscl` files are formatted with Prettier and `@clarusjs/prettier-plugin`. Check oxfmt's plugin support before
  revisiting.
- **oxlint on `.tscl`** (#305). oxlint's JS plugins don't support custom file formats yet ("research and scope out" for
  template syntax). ESLint with a processor is the path until they do.
- **Laying out every block with Prettier's Angular printer** (#306). Angular puts a block on lines of its own; in inline
  content (`Hello @if (x) {<b>world</b>}!`, an `@if` inside `<a>`, blocks alternating `<code>` and `<span>`) the new
  line breaks render as spaces. Measured on the docs site: 11 of 72 pages showed different text. The plugin keeps such
  blocks as written, laying out only blocks whose edges already have whitespace or touch block-level elements.

## Docs playground

- **The preview frame as a page of the site (`/repl/frame`)** (#243). A sandboxed frame without `allow-same-origin`
  has an opaque origin, and module scripts are fetched with CORS, which static hosts don't send for `/assets`. The frame
  is a `srcdoc` document instead, with the runtime bundled into one inline script (`virtual:repl-runtime`).

## The HTML contract

- **A contract version in the HTML** (a `data-cl-v` attribute or a meta tag the runtime checks), 1.0 planning. Nothing
  would read it: a page, its fragments and its scripts come from one build, and a fragment from another deploy is
  already refused by its `cl-build` id. It would cost bytes on every page to guard a mix that can't happen. Instead,
  the contract (architecture.md §5) is frozen for each major version: minors only add parts an older runtime ignores.

- **A repeated `<icon>` as one `<symbol>` and `<use>` references** (#2136, batch 134). Each `<icon>` inlines its body,
  so an icon used several times on a page repeats it. Measured by rewriting the built pages, each body used more than
  once moved into one `<symbol>` at the start of `<body>`: on the docs site 6 of 988 pages repeat an icon, and each grows
  by about 22 B gzip; on ui.clarusjs.com 107 of 440 do, the median grows by 52 B gzip, and the best page (a marketing
  block with 19 repeats) saves 726 B of 31 KB. With brotli, which Netlify serves, every page grows. The compressors
  already remove the repeats, so the `<symbol>` wrapper and `<use>` references are what's left. It would also change
  the rendered HTML, and a page would have to collect icons across components and islands while rendering. The one
  thing it would fix, the repeated gradient ids of coloured sets, is better done by prefixing ids per use if it bites
  (the `ponytail:` in `src/compiler/icon.ts`).

## CSS

- **`:dir(rtl)` in shipped CSS** (batch 69). Vite 8 minifies CSS with Lightning CSS, which writes `:dir(rtl)` as
  `:is(:lang(ar), :lang(he), …)` for its default browser targets. A `dir="rtl"` attribute never matches that, so a
  built site silently lost every right-to-left rule (measured on ui.clarusjs.com: the submenu arrow, the switch thumb).
  Right-to-left rules go by the attribute instead, `:where([dir='rtl'] *, [dir='rtl'])`, which keeps `ui.css`'s
  zero-weight selectors. The limit: a `dir="ltr"` island inside a right-to-left page still matches, as `:dir()` wouldn't.

## Server

- **Starting component and layout loaders alongside the page's `load()`** (batch 46, again for #1967 in batch 99). Remix
  and SvelteKit run loaders in parallel, and a slow page `load()` delays every layout loader here. Tried in batch 46
  (40069f00, 6af3a2db) and reverted (5ba226c3): a page's `load()` is an access gate, and a request it redirects or
  rejects (a signed-out visitor) still ran every loader, with their side effects and their reads of private data.
  `test/server/loaders-after-load.test.ts` pins the order. `hooks.handle` (or a folder guard, which the site's own 404 and
  500 pages skip when they have no `load()`) checks access before any loader; parallel loading would need a declared gate that runs first.
