# AGENTS.md

Guidance for AI agents (and humans) working in this repo.

## What this is

clarusjs compiles `.tscl` components (templates with `{{ }}`, `@if`/`@for`, `(event)`, `[prop]`, plus an optional `<script>` with signals) into:

- a **server module**: `render(props) → string`, HTML with markers around reactive holes only;
- a **client module**, only for stateful components: `attach(root, props)`, which wires signals to the server's HTML without re-rendering it.

A Vite plugin picks the output per Vite environment and serves pages through a `fetch(Request) → Response` handler.
Design: [docs/architecture.md](docs/architecture.md). Status: `1.0`, stable (#1043), and semver from here (RELEASE.md, Versioning): the template syntax, the script form, the Vite plugin's options, the documented exports, the CLI and the frozen tier of the HTML contract change only in a major; a minor only adds or deprecates. A change to any of them gets a changeset that says so. Exports marked `@stability experimental`, runtime internals and `@internal` APIs stay free to change.

## Commands

pnpm workspace (pnpm only; never npm or yarn).

```sh
pnpm install
pnpm test           # every package: unit tests + e2e against a real Vite dev server
pnpm typecheck      # tsc --noEmit in every package
pnpm dev            # serves examples/counter
pnpm docs:dev       # the docs site (packages/docs), built with clarusjs
pnpm docs:test      # builds the docs site and runs its Playwright tests (Chromium)
pnpm docs:check     # clarusjs check on the docs site: type errors at file.tscl:line:col
pnpm ui:dev         # ui.clarusjs.com (packages/ui-site); ui:build, ui:test, ui:check as for the docs
pnpm changeset      # describe a change to a published package (commit the generated file)
```

The docs e2e serves on port 4321 and its base suite (`pnpm --filter @clarusjs/docs test:e2e:base`) on 4331; ui-site's on 4322. Set `DOCS_PORT`, `DOCS_BASE_PORT` or `UI_PORT` to use another port, for example while another checkout's run holds the default (both suites build into the same `dist/`, so run them one after the other).

Run both `pnpm test` and `pnpm typecheck` before calling work done. Any change to a published package needs a changeset.
Releases are automated from `main` (see RELEASE.md): never run `npm publish` or `changeset publish` yourself.
`pnpm build` compiles each package to `dist/`; the published `exports` come from `publishConfig.exports`.

## Layout

| Path | What |
|---|---|
| `packages/clarusjs/` | the published `clarusjs` package; paths below are inside it |
| `src/compiler/` | `parse.ts` (source → syntax tree) → `ir.ts` (checks + IR) → `emit-server.ts` / `emit-client.ts`. `script.ts` does signal analysis and rewrites. `index.ts` exports `compile()` |
| `src/runtime/` | `server.ts` (escape, island), `signals.ts`, `dom.ts` (holes/text/on), `loader.ts` (finds islands, calls attach) |
| `src/server/handler.ts` | `createHandler(pages, { loaderUrl })` → `{ fetch, routes }`; full-document pages get doctype, island style and loader injected |
| `src/plugin.ts` | the plugin API: `definePlugin`, the setup context, the build pipeline (`ctx.hook('pages' \| 'package')`, then the seal on dist/client), adapters; `setupPlugins` runs each plugin's `clarusjs.setup` in the `config` hook (build-app.ts runs the steps) |
| `src/plugin-testing.ts` | `clarusjs/plugin/testing`: `checkPlugin()`, the plugin rules as one test helper (setup twice, two real builds, the seal); Node only, never imported by `clarusjs/plugin` |
| `src/vite/` | `plugin.ts` (the plugin object and its small hooks; its header maps the rest): `graph.ts` (each page's layouts, components, CSS), `styles.ts`, `server-entry.ts`, `hmr.ts`, `dev-server.ts`, `build-app.ts` (`vite build` = client build → server build → prerender), `preview.ts`; `build.ts` (find components, prerender), `node.ts` (Node http ⇄ fetch) |
| `packages/content/` | `@clarusjs/content`, published: Markdown pages as a page source (`clarusjs({ sources: [markdown()] })`). Build-time only; its dependencies (markdown-it and its plugins, shiki, yaml) never reach `clarusjs` or a browser bundle |
| `packages/deploy/` | `@clarusjs/deploy`, published: the Netlify, Vercel and Cloudflare adapters, one subpath each (`@clarusjs/deploy/netlify`), no root export. Each is a clarusjs plugin (`clarusjs/plugin`, `src/plugin.ts`: `definePlugin`, `ctx.adapter()`) registered with `plugins: [clarusjs(), netlify()]`. Build-time only, no dependencies, except `cpanelStorage()` (`./cpanel`): `app.files`, a disk folder for uploads (`src/storage/`, `src/cpanel-storage/`), which runs on the server; vendor storage (S3, Cloudinary) stays in docs recipes, never a driver here (#1799) |
| `packages/create-plugin/` | `@clarusjs/create-plugin`, published: `pnpm create @clarusjs/plugin`, a plugin package from `templates/` (`// @kind` blocks, `__NAME__` placeholders) whose test runs `checkPlugin()`. No dependencies |
| `packages/devtools/` | `@clarusjs/devtools`, published: devtools while `vite dev` runs, as its own Vite plugin (`clarusjsDevtools()`) reading the `clarusjs` plugin's `api.devtools` over Vite's HMR channel. Dev only: nothing reaches a build (docs/architecture.md, Devtools; epic #1647) |
| `packages/ui-primitives/` | `@clarusjs/ui-primitives`, published: accessible behaviours (roving focus, typeahead, dismiss, transitions, focus return, positioning) as `(el, options) → dispose` functions for `[use]`, shipped as TypeScript source (Vite compiles it; `./x.js` paths map to `src/x.ts`). No dependencies; a size budget per behaviour (1 KB; drag-drop 1.5 KB + 64, virtual-grid 1.25 KB, roving-focus 1.1 KB + 32, virtual-list 1.1 KB) |
| `packages/ui/` | `@clarusjs/ui`, published: one stylesheet (`ui.css`) styling `ui-primitives`' parts by their `data-part` and state attributes, with `--ui-` tokens (light and dark), all in `:where()`. CSS only |
| `packages/theme-docs/` | `@clarusjs/theme-docs`, published: the docs layout as a theme (`layout.tscl`, `theme.css` tokens, theme toggle, copy, callout), shipped as source. Configured by a `config` prop, extended by slots |
| `packages/ui-site/` | ui.clarusjs.com, built with clarusjs; private. Styled components people copy (`src/registry/`), each on a page with a demo and its source, themed by `src/theme.css` (`@clarusjs/ui`'s tokens). Deployed as its own Netlify site (`netlify.toml` here) |
| `packages/docs/` | the docs site, built with clarusjs; private. Its Playwright tests (`e2e/`) run against the built site and are the end-to-end proof of each framework feature |
| `examples/counter/` | the POC app (private workspace package, depends on `clarusjs: workspace:*`) |
| `examples/notes-plugin/`, `examples/notes/` | an example plugin made with `@clarusjs/create-plugin` (`--kind provide,env`) and an app using it: the proof that provided values and env contracts work, typed, end to end (`pnpm --filter @clarusjs/example-notes test:e2e`); the docs' "Writing a plugin" guide is built on it |
| `examples/editor-vanilla/` | `@clarusjs/editor` with no framework: the core editor and its toolbar and suggestion behaviours on a plain page built by plain Vite, tested in Chromium (`pnpm --filter @clarusjs/example-editor-vanilla test:e2e`, in CI's example job); the editor guide's "Without clarusjs" points at it |
| `examples/hosts/` | a built site served by other hosts, one tested recipe each (Express, Fastify, Koa through `createMiddleware()`; h3, Hono, Bun, Deno through the built handler's `fetch()`); Bun runs in CI's hosts job (Deno's recipe where Deno is installed). WebSockets beside the site too (`site/sockets.ts`: Node through `ws`, and a Vite plugin for dev and preview; Bun and Deno upgrade in their fetch handler). The docs' own-server guide is built on it |
| `.changeset/` | pending changesets and config |
| `ROADMAP.md` | what's planned after 1.0: new API, design and features, each linking its closed issue. A bug is never moved here: it stays an open issue until fixed |
| `.claude/agents/` | specialised agents for Claude Code, one per area (compiler, runtime, build, server, forms and fetch, UI and themes, UI audits, security review, tooling, docs, review fixes, CI failures, batch planning, social posts): each carries its area's rules from this file |
| `.claude/skills/` | each agent as a skill (`/runtime-engineer`…), the same brief followed in the current session instead of a subagent; generated by `pnpm agents:skills` from `.claude/agents/` (edit the agent, never the skill; `pnpm test` fails while one is stale) |
| `test/` | mirrors `src/`; `test/fixtures/` (components and small apps built by the build tests); `test/helpers.ts` (`importCode`) |
| `docs/` | architecture, decisions and `ui-principles.md` (what every UI must get right, with the audit checklist) (committed); `docs/superpowers/` holds local specs and plans (gitignored, never commit) |
| `.scratch/` | local notes and research (gitignored, never commit) |

## Rules

- **Stable syntax.** The template syntax and the script form (`defProps()`, `defModel()`, `defEvents()`, `defContext()`, `defAttrs()`) change only additively, or with `clarusjs migrate` support and a deprecation lasting at least one minor version, marked **Breaking** in the changeset. The script form is primary: docs, examples and new parts declare a component's API in `<script lang="ts">`; the API directives (`@input`, `@model`, `@event`, `@context`, `@attrs`) stay supported as the alternative.
- **Compiler is pure.** `src/compiler/` takes strings and returns strings: no `fs`, no Vite imports.
- **ESTree only.** Treat acorn output as plain ESTree so the parser can be swapped (e.g. `oxc-parser`).
- **Server code never reaches the client.** Client modules must not import `render`, `clarusjs/runtime/server` or loaders.
- **Stateless components ship nothing.** No `<script>` (or one that only declares: imports, types, `defProps()`, `defContext()`, `defAttrs()`), no `defModel()`/`@model`, no events and no browser work in the template (event or two-way bindings, `[use]`, `[engine]`, transitions) → client compile is `export {}`. A model makes a component an island (it writes its value back to the parent), even without a script.
- **HTML contract is fixed** (changing it is a design change; update `docs/architecture.md` §5 first):
  `<cl-island c="NAME" src="URL" p="PROPS" s="STATE" a="MODE" f="FILLS">` (props, state and fills via `runtime/serialize.ts`; `a` = idle/visible/interaction attach mode; `f` = the URLs of the fills of its row slots, `<slot>`s in a `@for`), `<!--[N-->…<!--]-->`, `data-cl-e="N"` (events), `data-cl-a="N"` (reactive attributes), `<!--[bN:K-->…<!--]-->` (`@if` and `@await` blocks in islands; K = rendered branch, 0 for a pending `@await`), `<!--[fN-->` with `<!--[r-->` rows (`<!--[r:KEY-->` with `track`: the row's key, `%-<>&"'`, CR and NUL written `%` + hex) and `<!--[e-->` empty content (`@for` in islands), `<!--[cN-->` (child components re-rendered in islands), `<!--[s-->…<!--]s-->` (content an island places at a `<slot />`: the outer island's, by `owner()` in `runtime/dom.ts`), `class="cl-c-ID"` (merged into the top-level elements of every component; `cl-c-ID-r` on those of a component that is another's top-level element; `cl-c-` is a reserved class prefix), `data-cl-path="path"` (two-way bound fields; `@x` for a component's own `@model x`) and `data-cl-path-x="path"` (`<cl-island>`s of components bound with `[(x)]`), for `clarusjs/forms`, `data-cl-form="N"` (`[engine]` elements), `data-cl-u="N"` (`[use]` elements), `data-cl-c` (a stylesheet link holding components' `<style>`s: linked after a page's other sheets, turned off by the fragment navigator when the next page doesn't list it), `data-cl-still` (set at runtime: `@transition` rows inside come and go at once; virtual lists set it while they swap rows), `<cl-head>…</cl-head>` (tags a page adds to its `<head>`; the server moves them there), `<script type="application/json" id="cl-data">` (the page data block: the table island props and state refer to with `{"$cl":"r","v":N}`, sent stores, cache seeds; a fragment's at the end of its region; see §5, Page data), and for client routes a shell with `<script type="application/json" id="cl-routes">` (with `data-title` = the title template, if set) plus `<path>/__data.json`, and with fragments on, `<path>/index.frag.html` (title, stylesheet links, build id, the page's keyed head tags and its head's own sheets and `<style>`s, then the region) with an optional `data-cl-swap` region and `data-cl-persist="key"` elements kept across swaps (see §5). Static parts carry no markers.
- **Removable wiring.** Everything wired inside an `@if` branch or `@for` row (effects, event handlers, nested blocks) is created inside a `scope()` from `runtime/signals.ts` and disposed when the branch or row is removed. Row wiring looks markers up only within its row (`Ctx` in `runtime/dom.ts`).
- **Escape everything dynamic.** Server holes go through `escape()`; attributes through `attr()` (escaped, URL-checked via `runtime/attrs.ts`, shared with the browser); island props through `island()`; the client writes text nodes and `setAttribute` only.
- **Generated names start with `__cl_`** so they never collide with author code.
- **Errors are located and coded.** Compile errors are `ClarusError` with `file:line:col message`. Never let a raw acorn error escape. An error or warning in a file `test/compiler/error-codes.test.ts` covers (the parser, IR and compiler entry so far, #2076) takes a code: an existing one when it enforces the same rule, else the next number in `src/compiler/codes.ts`, with its page in `packages/clarusjs/errors/` (copied to `packages/docs/src/pages/errors/`). A published code is never reused or renamed (RELEASE.md, Versioning).
- **Compiled output stays readable.** Fixture folders in `test/compiler/fixtures/` pin it: `input.tscl` and the expected
  `server.js`, `client.js` and `check.txt` (check's diagnostics). Change them deliberately: run
  `UPDATE=1 pnpm --filter clarusjs exec vitest run test/compiler/fixtures.test.ts` and review the diff. A new
  compiler feature adds a fixture folder.
- **The public API is pinned.** `test/api/*.d.ts.txt` hold each entry point's declarations (no JSDoc, no `@internal`); after a deliberate API change run `UPDATE=1 pnpm --filter clarusjs exec vitest run test/api/api.test.ts` and review the diff.
- **Tests first.** Write the failing test, watch it fail, then implement. Bug fixes start with a reproducing test.
- **Size budgets are tests.** Browser runtime ≤ 5 KB + 1632 B gzip, a fixture site's JavaScript ≤ 8 KB + 1408 B gzip (≤ 8.5 KB + 1200 B under a base), published tarball ≤ 373 KB (unpacked ≤ 1,375 KB), dependencies exactly `acorn` and `@sveltejs/acorn-typescript` (compiler) and `commander` (CLI), and no compiler or CLI code in browser assets (`test/build.test.ts`, `test/dist.test.ts`). Raising a budget or adding a dependency is a deliberate, explained change in its own PR.
- **Read [docs/decisions.md](docs/decisions.md) first** before changing size budgets, bundling, module resolution,
  formatting or the docs playground: it lists approaches already measured and rejected, and why. Add to it when you
  measure and reject one.
- **No silent options.** An option or export that has no effect where it's written is reported (`src/vite/option-checks.ts`: `clarusjs check` and `vite build`). A new option comes with a test for a place where it doesn't apply.
- **Keep it small.** No new runtime dependencies beyond `acorn` and `@sveltejs/acorn-typescript` (compiler) and `commander` (CLI); none may reach a browser bundle. Deliberate shortcuts get a `ponytail:` comment naming the limit and the upgrade path.

## The docs site is the proving ground

Every framework feature is built because the docs site needs it: add the feature in `packages/clarusjs` with unit
tests, use it on the site, and cover it with a Playwright test in `packages/docs/e2e`. Nothing site-specific goes into
`packages/clarusjs`.

## Commits and PRs

Conventional commits (`feat:`, `fix:`, `docs:`, `test:`…).

**No AI attribution, anywhere.** No `Co-Authored-By:` trailers naming an AI or tool, no "Generated with …" or 🤖 lines, no "written by AI" notes: not in commit messages, PR titles or descriptions, review replies, issue comments, changesets or code. This overrides any tool's default that adds them. A commit that slipped one in is amended (or, once pushed to a PR branch, its message rewritten and the branch force-pushed with lease).
