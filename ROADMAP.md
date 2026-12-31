# Roadmap

What's planned after 1.0. Each entry is new API, a design question, performance work or a feature, not a bug: bugs
stay open as issues and are fixed before 1.0. An entry links the issue that holds its research, measurements and
proposals; that issue is closed, and work on an entry starts with a new issue (or the old one reopened).

Nothing here has a date. Order within a section is rough priority.

## Compiler and templates

- **Polymorphic components** and **`@extends` in the script form** (#830 P8, P10).
- **Plain-text emails:** a text version of a view rendered with `renderDocument()`, to send beside its HTML (#2120).
- **Callback props across islands**: sugar for passing a function to an island; `clarusjs check` already reports one (#833·4).
- **Destructuring in the `@for` head** (#842 P9).
- **Events and bindings inside a fill that receives data** in an island (#1263 part 3); today a located error.
- **Recursive and nested trees:** C1, N7, C8, and the nesting depth past which Chromium's DOM breaks the markers (~170 levels) (#845).

## State and data

- **Lenses across islands:** a `lens()` passed to a child island's model, serialised as a path (#833, with the model rework; design in #1299).
- **Send only the props the browser reads**, and share one part of a value between islands (#837 P6).
- **Mutations:** rollback and `pendingMutations`, page actions with `refresh()`, per-request data for client routes, loaders alongside `load()` (#838 P2b, P3).
- **Field-level reads and writes across islands** (#836 P3).
- **Fetching:** streaming `@await` outside islands (an HTML contract addition), `fetch` in `LoadContext`, timeouts, error boundaries, nested `<script server>` waterfalls (#867).
- **Search-as-you-type cancellation** helpers (#868·2).
- **Page caching:** cache headers per page, validators, freshness, tags, ISR (#869).
- **Reactivity DX:** named signals (with devtools), signals read from outside code (#884 P6, P8).

## Lists

- **Large lists:** filtering and virtualisation at 10k–100k rows (#843 P2, P3, P5–P8).

## Layouts, guards and routing

- **Layout composition:** where config layouts go, per-layer opt-out, named stacks (#847 2/P5, 6/P6, P7).
- **Guards:** typed guard context, memoised guards (#848 P3, P7, P9).
- **Layout data:** re-rendering only inner layers, render-from-region for fragments (#849 P1, P4–P7).
- **Layout authoring:** typed params end to end, per-level error and loading pages, island pages filling slots (#850 4, 6, 8).

## Forms and submission

- **Page actions**, one endpoint for no-JS and JS submits, pending state without the engine, method override, focus after a submit, optimistic updates (#859 2, 4, 6).
- **Turbo-style POST form swaps** (#859·5; documented as a full load today).
- **Native constraints rendered on the server from a schema** (#1108).

## Islands and attach

- **Clicks before the loader runs:** an early inline script that replays them (#834 P1).
- **Progressive forms on page routes** (#834 P6, fixes 6 and 7).

## Navigation and motion

- **Ending a view transition at the swap** (#903·1; navigation-script bytes).
- **Transitions:** reversing an interrupted keyframe enter, where focus goes during a leave, steps in hidden tabs (#909·4, 5, 8).
- **Tween and spring signals**, a reduced-motion signal (#911·5).
- **`sortable-list` animating while dragging**, not only on drop (#912).

## Components and UI

- **Overlays:** browser-support docs, the tooltip's bytes, dialog results, server-opened and controlled dialogs, `confirm()` (#863·6–9).
- **Compound components:** typed-key readers, interactive parts, an item registry, `uid()`, `generic="T"`, a server-side collection (#864).
- **Styling compound components:** `::part()`, part classes, variants, a token tier (#865).
- **Base colour tokens in `oklch()` with `light-dark()`** (#1209).
- **ui.clarusjs.com:** a CLI to add registry components (#781); prompt-template and chat-composer blocks (#1178, #1180, #1181).

## Styling

- **Ideas beyond Vue and Svelte:** per-page CSS, layers, parts, variants, typed tokens (#823).
- **CSS pipeline:** cascade order by dependency with opt-in layers, fewer render-blocking requests, source maps for component styles in dev (#824 P5's dev part, P7, P8).
- **Scoped CSS:** `:global()` syntax and the rest of the compiler audit (#826).
- **Third-party styling:** Sass, CSS Modules and the other tools beyond the located errors and warnings shipped (#827).

## Images

- **`<image>` with good defaults**, **providers chosen by URL**, **`@clarusjs/image`** for build-time resizing, **resizing before upload** (#815: #811–#814).

## Docs and docs theme

- **Content features:** more callout kinds, collapsible callouts, cards and badges in Markdown, a word-wrap toggle, twoslash (#914).
- **Theming:** a brand colour on `:root` in dark mode, archived versions' menus (#915·2, 5).
- **First load:** the theme's critical CSS inlined, or its three sheets merged (#916·8).
- **Docs in several languages** (#128).
- **Build:** output size by section, build time (#917·5–8).

## AI apps

- **Chat on the client:** an adapter package for the Vercel AI SDK's chat, safe streaming Markdown (escaped HTML on the server, the same tokens in the browser), an AI chat block on ui.clarusjs.com (#875 P5, P6, P7).
- **Streamed components:** tool calls that stream server-rendered component HTML into an island (#875 P9).
- **A check for streams that never stop:** `clarusjs check` warns about an endpoint's `ReadableStream` whose `start()` loop never checks for cancel (#875 P10).
- **Agent-facing endpoints:** a per-endpoint cross-origin opt-in (public APIs, MCP clients, browser agents), a core `llms` option (llms.txt from every page's title and description), robots rules for AI crawlers, MCP sessions that survive serverless, and ui.clarusjs.com's registry as JSON (#872 P3, P8, P10, P11, problem 9).
- **An app's own MCP server:** `createMcpServer()`, `mcpEndpoint()` and `defineTool()`, and a recipe with an e2e test (#1342, #872 P6, P14).
- **The clarusjs MCP tools:** `compile` and `check` from the project's own clarusjs, better `docs_search` ranking, capped output, `check` on chosen files, new `routes`, `ships`, `component_api` and `migrate` tools, a dev-server bridge, Markdown for each docs page, and a test that the installed guidance keeps up with each minor (#873 P2, P3, P5–P7, P9–P17).

## Build and dev speed

- **A persistent cache** for compiles and Markdown conversions between runs, keyed by content and options (#887 P5, #889 P6).
- **Fewer repeated runs:** the config analysis once per build, and an incremental page graph in dev (#887 P7, P8).
- **Edits without reloads:** a stateless component, page or layout edit re-renders in place (server fragment HMR), `+layout.load.ts`, guards and loaders re-render instead of reloading, and page-level form values and scroll survive an edit (#889 P7, P8, P12).
- **A prebundled client runtime** when clarusjs comes from npm (#889 P9).
- **A native compiler**, measured in two prototypes: Zig (about 20× faster, blocked on a mature TypeScript parser) and Rust with oxc (8–24× faster, byte-identical on its subset). Worth it only once builds are bound by compile time and `check`'s readers of the tree can follow (#924, #926).

## Offline and installable

- **A built-in service worker:** `clarusjs/service-worker`, written after prerender with the URL shapes clarusjs serves (fragments, `__data.json`, trailing slashes), a manifest and registration injected, Workbox-free (#921 P3, #923 P3, P4).
- **A vite-plugin-pwa recipe** for those who prefer Workbox, and precache size advice for large sites (#921 P1, #923·9).

## Without a build

- **A CDN recipe:** a single-file browser build of the loader and runtime, with an import map entry, and a warning when two runtime copies load (#919 P1).
- **Directives for pages without a compiler:** `cl-text`, `cl-show`, `cl-on`, `cl-model` and the rest as a separate package, CSP-safe, about 3.5 KB (#919 P2).
- **Other backends:** the island markup and serializer documented for servers that aren't JavaScript (#919·6).
- **Compiling in the browser:** an opt-in `clarusjs/browser` entry for `<script type="text/tscl">`, and a lean JavaScript-only compiler (#920 P2, P3).
- **Playground:** located errors and warnings in the editor, the preview on its own origin or thread, and state kept between runs (#920 P1, ·3–·9).

## Testing

- **Testing routes:** `createTestApp()` for requesting a route in process, context factories for unit tests, `app.render(page, { params, data })`, prerender assertions and an adapter smoke helper (#892 P1–P5).
- **In a real browser:** mounting a component in Vitest browser mode with its scoped CSS, a Playwright component-testing adapter, stories, and axe scoped to the component (#900).
- **Template lines in traces and coverage:** holes and `@if`/`@for` branches mapped to their template lines, like scripts already are (#894·1, ·3).
- **A project scaffolder** with a component test, a Playwright spec and a CI file (#894·6).
- **A Testing Library adapter** for `clarusjs/testing`, if asked for (#893 P4).

## Devtools

- **Live state:** editing an island's state from the panel, a dev-only registry of signals and effects with who wrote each value, effect run counts and a timeline of attaches, effects and navigations (#855 P2, #853 phase 5).
- **Precise picking:** each element's own source line on demand, and a wrapper component shown apart from the component it renders (#855 P4).
- **Requests:** saved requests, a guard tracer, a `load()` data viewer and "copy as a Vitest test" (#854 P3).
- **SEO:** the checks as build warnings and a `clarusjs seo` command for CI, a whole-site tab, and previews for each social site with its crop (#852 phases 1, 2, 4, 5).

## Tooling

- **Editor support:** icon themes upstream and GitHub highlighting (#45, #48).
- **Editor speed on large components:** diagnostics without code generation, in a worker, incremental virtual code, block-level caching and lazy start-up indexing (#877 P1, P3–P9).
- **Editor refactors:** renaming an event, a component by renaming its file, slot names and context keys; code actions that honour their kind, "Convert to script form", "Wrap in element" and "Extract component"; range formatting; commands for compiled output and restarting the server (#878 P5–P13).
- **Editor language features:** whole-node diagnostic ranges, navigation for events, slot fills and CSS classes, an outline of the component's API and blocks, scoped-class completion, generated names (`__cl_…`) kept out of TypeScript's completions, island cost as a CodeLens or inlay hint, and workspace symbols for components (#879·7–10, P8–P16).
- **Highlighting details:** names declared in block headers (`@for (x of …)`, `let i = $index`), `@input` defaults and JSON-LD holes (#880·7, ·8, ·17, ·18).
- **Type-aware linting on TypeScript 7.1**, once typescript-eslint supports it (#342).
- **Flow trace:** the docs playground and the dev recorder (#1546 steps 2 and 3).
- **clarus-bot:** PR checks for AGENTS.md rules (#937).
- **Faster CI:** more Playwright workers (measured first), path filters for site-only changes, the release job reusing CI's checks, one root Vitest run, the slowest test files split, a lighter Node 22 leg and cached browsers (#891 P3, P5–P8, P10, P11).

## Security

- **Trusted Types** (#898, #899·4) and **security lint rules** (#899·5).
