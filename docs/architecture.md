# clarusjs architecture

> How clarusjs turns `.tscl` files into HTML and JS, where every piece runs, and
> how it plugs into Vite, servers, TypeScript and AI agents.
>
> Status: draft for the first proof of concept (POC). Background research
> lives in `.scratch/` (not committed). Items marked **(later)** are designed
> for, not built in the POC.

---

## 1. One sentence

**A `.tscl` file is compiled into a server function that writes HTML, and, only
if it has state, a client function that attaches to that HTML. A route table
says when the server function runs: at build, per request, or in the
browser.**

Everything below expands that sentence.

## 2. Big picture

```mermaid
flowchart LR
  subgraph Author["You write"]
    SRC[".tscl components<br/>template + optional &lt;script&gt;"]
    LOAD["*.load.ts<br/>one loader per route"]
    CFG["vite.config.ts<br/>clarusjs({ routes })"]
  end

  subgraph Compiler["clarusjs compiler (TypeScript, pure functions)"]
    P[parse] --> C[check] --> IR[(IR)]
    IR --> ES[emit server<br/>render → string]
    IR --> EC[emit client<br/>attach → DOM]
    IR --> ET[emit types<br/>Inputs, views.d.ts]
  end

  subgraph Vite["Vite 8 (Rolldown + Oxc)"]
    ENV_S[server environment]
    ENV_C[client environment]
  end

  subgraph Out["Build output"]
    H["fetch(Request) → Response"]
    S["static .html files"]
    J["island JS chunks<br/>(stateful components only)"]
    M["clarusjs-manifest.json"]
  end

  SRC --> P
  LOAD --> ENV_S
  CFG --> Vite
  ES --> ENV_S --> H
  EC --> ENV_C --> J
  H -->|prerender static routes| S
  ENV_C --> M
  ENV_S --> M
```

Three rules make the whole system explainable:

1. **Server code is never in the client module graph.** The client compile
   of a `.tscl` file contains no `render`, no loader, no template strings. This
   is by construction, not by tree shaking.
2. **Only stateful components produce client code.** A component without a
   `<script>` and without a `@model` input has no client module at all. Zero
   bytes, always. (A `@model` input makes a component an island: it writes its
   value back to the parent, so it needs client code even without a script.)
3. **One handler produces all HTML.** SSR calls it per request. SSG calls the
   same handler at build time and saves the result. They cannot drift apart.

## 3. Where does my code run?

This table is the heart of clarusjs. `clarusjs explain` prints it for a real route.

| You wrote | `static` route | `server` route | `client` route |
|---|---|---|---|
| Template markup (`<h1>{{ user.name }}</h1>`) | build | each request | browser |
| `*.load.ts` loader | build (once) | each request | server, called by the browser over HTTP |
| `<script>` of a stateful component | build/server (initial values) **and** browser (attach) | server **and** browser | browser |
| `(click)` handlers, `state`, `derived` | browser | browser | browser |
| `@input` types, template checks | compile time only | compile time only | compile time only |

Nothing else runs anywhere. No hidden prefetch, no hidden cache.

## 4. The compiler

Written in TypeScript. A pure `compile(source, options) → { code, map, meta }`
function, called by the Vite plugin and the `clarusjs check` CLI. No file system
access inside the compiler.

```mermaid
flowchart TD
  SRC[".tscl source"] --> PARSE["parse<br/>hand-written template parser<br/>acorn for &lt;script&gt; and {{ expressions }}"]
  PARSE --> AST["AST<br/>elements, text, holes, directives<br/>ESTree for JS parts"]
  AST --> CHECK["check<br/>• unknown components / names<br/>• (event) outside stateful component<br/>• escaping context per hole<br/>• malformed @if / @for"]
  CHECK --> IR["IR<br/>static parts · holes · reactive holes · child components · events"]
  IR --> SERVER["server emitter<br/>render(props) → string"]
  IR --> CLIENT["client emitter<br/>attach(root, props)<br/>(only if stateful)"]
  IR --> TYPES["type emitter<br/>virtual TS for tsc<br/>Inputs interface"]
  IR --> META["meta<br/>stateful? children? bytes?"]
```

### Built-in tags: `<icon>`

`<icon name="set:name" />` is the one tag the compiler knows by name (a component imported as `icon` wins over it).
The compiler stays pure: the caller passes `CompileOptions.icon`, which finds the icon (the Vite plugin, `clarusjs
check`, the language server and the MCP server pass `resolveIcon` from `clarusjs/icons`, which reads the
`@iconify-json/*` sets the project installs). `lower()` rewrites the tag into a plain `<svg>` element (1em high, the
icon's `viewBox`, `aria-hidden` unless labelled) with the icon's body inside, so it adds no HTML-contract marker: in an
island it behaves like any element (bound attributes get `data-cl-a`, and inside `@if` / `@for` its markup is part of
the client code). The name must be static; a bound name, content inside `<icon>`, or an unknown set or icon is a
located error.

### 4.1 Why TypeScript, not Rust or Go

- Vite 8 already does parsing, bundling and minifying in Rust. Compiling
  templates is rarely the slow part. Astro's Go-to-Rust rewrite gained about
  6% on build time.
- Svelte, Vue (including Vapor), Solid, Marko and Angular all compile in JS/TS.
- Passing ASTs between JS and native code is the expensive part, and strings
  are cheap. So the compiler takes a string and returns a string. A Rust port
  (on Oxc) can replace it later without touching anything else **(later, only
  if profiling says so)**.
- Internal JS types are ESTree only, so `oxc-parser` can replace `acorn` with
  no other change.

### 4.2 The IR

The IR is plain data, so it can be dumped for debugging (`clarusjs explain --ir`).

```ts
// shape (simplified)
type ComponentIR = {
  name: string                 // 'counter'
  inputs: Input[]              // from @input
  script?: ScriptIR            // present ⇒ stateful
  nodes: Node[]                // static and dynamic parts, in order
}
type Node =
  | { kind: 'static', html: string }
  | { kind: 'hole', expr: string, context: 'text' | 'attr' | 'url', reactive: boolean, index: number }
  | { kind: 'event', name: 'click', handler: string, index: number }
  | { kind: 'component', name: string, props: Record<string, string>, stateful: boolean }
```

A hole is **reactive** only when its expression reads a `state` or `derived`
of the component's own script. Everything else is rendered once and never
touched again.

### 4.3 What the output looks like

Source:

```kick
{{-- components/counter.tscl --}}
<script lang="ts">
  const { start = 0 } = defProps<{ start?: number }>()
  let count = state(start)
  const double = derived(() => count * 2)
  function add() { count++ }
</script>

<button (click)="add()">Clicked {{ count }} times (double: {{ double }})</button>
```

Server output (readable, roughly what you'll see in `dist/`):

```js
import { escape as __cl_escape, island as __cl_island } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (![].includes(__cl_k)) throw new Error(/* "<counter> has no <slot />…" */)
  const { start = 0 } = __cl_props
  let count = (start)
  const double = (() => count * 2)()
  function add() { count++ }
  return __cl_island("counter", "/src/components/counter.tscl?import", { start }, "<button data-cl-e=\"0\">Clicked " + "<!--[0-->" + __cl_escape(count) + "<!--]-->" + " times (double: " + "<!--[1-->" + __cl_escape(double) + "<!--]-->" + ")</button>", { count }, __cl_opts?.attach)
}
export { __cl_render as render } // its own name inside: a script may import a render of its own (#1861)
```

Client output:

```js
import { state, derived, holes as __cl_holes, text as __cl_text, on as __cl_on } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const { start = 0 } = __cl_props
  const count = state(__cl_state && "count" in __cl_state ? __cl_state.count : start)
  const double = derived(() => count.get() * 2)
  function add() { count.set(count.get() + 1) }

  const __cl_h = __cl_holes(__cl_root)                   // finds <!--[n--> markers, once
  __cl_text(__cl_h[0], () => count.get())               // updates only that text node
  __cl_text(__cl_h[1], () => double.get())
  __cl_on(__cl_root, 0, "click", ($event) => { add() }) // delegated, matched by data-cl-e="0"
}
export { __cl_attach as attach }
```

`count++` became `count.set(count.get() + 1)`. That rewrite is the only
"magic", and it's visible in the output. Names clarusjs generates start with
`__cl_`, so they never collide with names in your `<script>`.

### 4.4 `await` in a script: async render (#430)

A page or a component without an island can `await` at the top level of its `<script>`
(`const posts = await json(url)`): the awaited data is in the HTML, and nothing ships. Its
server output is `export async function render(…)`, which returns a `Promise<string>`.

- **Composition stays synchronous unless it has to wait.** A parent can't know whether a child
  awaits (each file is compiled alone), so where a template calls a component or places slot
  content, the server output joins its parts with `__cl_join([…])`: a string when every part is
  a string (as before), a promise of one when a part is a promise. A page with no awaiting
  component anywhere renders synchronously, as before.
- **Not in islands.** An island's script still can't `await` at the top level (a located
  compile error naming `resource()` and `@await`): the browser attaches without waiting. An
  awaiting component *inside* an island is an error when the server renders it (the island
  re-renders its children in the browser, where it can't wait).
- **Who awaits.** The request handler, `render(name, props)` from `clarusjs/server`, the build's
  prerender and the client router `await` a page's render; nothing else changes.
- **Component loaders' data** (`loaded()`) is kept per render with `AsyncLocalStorage` by the
  server handler, so a render paused at an `await` never sees another request's data.
  `runtime/server` itself stays free of Node APIs (it also runs in the docs playground).

### 4.5 Context: from a component to its content (#465)

A component's script calls `provide(tabsKey, { id, value })`; a component rendered inside it, in its template or
in content passed to it at any depth, reads it with `const tabs = defContext(tabsKey)` (or, by a string key and
without a script, `@context tabs: { id: string; value: string }`).

- **Passed, not ambient.** Every render gets its context as the render option `cx`, and passes its own to each
  component it calls. Nothing is global, so it works the same in async renders, in the browser and on any runtime.
- **Content is a function.** Content for a slot compiles to `(data, cx) => html`; the component that receives it
  calls it at its `<slot />` with its own context. So content sees the context of where it is placed, not of the page
  that wrote it, and content passed on through a wrapper still reaches the provider. Hand-built string slots still
  work, without context.
- **Read when a child renders.** `provide(key, value)` compiles to a getter, so a child rendered later (an island's
  browser re-render) reads the current value. Values are passed like props, not subscribed to.
- **Islands.** An island can provide; it can't read context yet (a build error), since its browser attach has no
  incoming context. A component without a script inside an island's block or region that reads context provided
  above the island fails when the island re-renders it in the browser. No marker changes: §5 is unchanged.

## 5. The HTML contract

What the server writes, and what the client reads. This is the hardest thing
to change later, so it's fixed now.

From 1.0 the contract has two tiers (decided for #1043; see Stability at the end of this section):

- **Frozen for the major version:** what authors and hosts write or read. These are the page and author attributes
  (table below), `data-cl-swap`, `data-cl-persist`, `data-cl-reload` and `rel="external"`, `<cl-head>`, the reserved
  `cl-c-` class prefix, and `<cl-island>` with its `a` attribute. A minor may add one, never change or remove one.
- **Free within a build:** the markers between one build's server and its runtime. These are holes, blocks and rows,
  `data-cl-e`/`-a`/`-u`/`-form`/`-path`, the `p`, `s`, `f` and `src` values, `#cl-data`, `#cl-routes`,
  `__data.json` and the `.frag.html` format. A minor may change them. Server and runtime always come from the same
  build: a page loads its own hashed chunks, and a fragment or client-route data from another build (its `cl-build` id
  differs) loads the page normally instead.

The HTML carries no contract version. The id follows the client build, so a fragment that passes (one from a deploy
that changed only server-rendered text, or with no id on either side, as in dev) was made for the same runtime.
There is never an older runtime reading newer markup to negotiate with.

```html
<h1>Ada Lovelace</h1>                         <!-- static: no markers, no JS -->

<cl-island c="counter" src="/assets/counter-3f2a.js" p='{"start":3}' s='{"count":3}'>
  <button data-cl-e="0">
    Clicked <!--[0-->3<!--]--> times (double: <!--[1-->6<!--]-->)
  </button>
</cl-island>

<script type="module" src="/assets/cl-loader-9c1e.js"></script>  <!-- only if page has islands -->
```

In a build, the page's `<head>` also has a `<link rel="modulepreload">` for the loader, for each island that attaches
at once (no `a`), and for everything those import (#834 P2). The loader finds islands at run time, so without them
each level would wait for the one above. Islands with an `a` mode aren't listed: they may never attach.

| Marker | Meaning |
|---|---|
| `<cl-island c src p s a>` | stateful component boundary: name, its JS chunk, its serialized props (`p`), the `state()` values it rendered with (`s`, omitted when it has none) and when to attach (`a`: `idle`, `visible` or `interaction`; omitted for the default, on load). `display: contents`, so it doesn't affect layout |
| `<!--[n-->…<!--]-->` | reactive hole `n`; the client replaces what's between |
| `data-cl-e="n"` | element with event binding `n` |
| `data-cl-a="n"` | element whose attributes read state; the client keeps them in sync |
| `<!--[bn:k-->…<!--]-->` | `@if` or `@await` block `n` inside an island; `k` is the branch the server rendered (`-1` for none). An `@await` is always rendered at `k = 0` (pending); in the browser 1 is `@then`, 2 is `@catch` |
| `<!--[cn-->…<!--]-->` | a child component inside an island whose props or slot content read state; the browser re-renders it, or, when it is a nested island, passes it the new props in place (its inputs are read-only signals; its state is kept) |
| `<!--[fn-->…<!--]-->` | `@for` list `n` inside an island; each row is wrapped in `<!--[r-->…<!--]-->` (with `track`, `<!--[r:KEY-->`: the row's key, `String(key)` with `%`, `-`, `<>&"'`, CR and NUL written `%` and their hex code, so it can't end the comment or the element around it and parses as written, so a list whose length changed before attach keeps the server's rows it still has, by key; a list as long is adopted by position, and keys that write the same marker (`1` and `"1"`) adopt none), `@empty` content in `<!--[e-->…<!--]-->`. Markers inside a row repeat per row and are looked up within that row |
| `<!--[s-->…<!--]s-->` | content an island places at a `<slot />`: owned by the island around this one (see below) |
| `<cl-island f>` | the fills of an island's row slots (#1263), as `{"slot name": URL}` serialized like `p`: each URL a module of the fill's author, `render(data) → HTML`, for the rows the browser adds. Omitted when the island has no row slot or none is filled |

An island's slot content (#465) sits in a slot range, `<!--[s-->…<!--]s-->`, one per `<slot />`. A `<slot />` in an
island is outside its `@if`, `@for` and `@await` blocks and outside the content it gives child components, so the
browser never re-renders the content: it is server HTML rendered in the scope of whoever wrote it, which may be
another island (with that island's markers). **Ownership:** a node belongs to its nearest `<cl-island>`, except that
each slot range it sits inside moves ownership one island outward (`owner()` in `runtime/dom.ts`); every lookup
(markers, event delegation, `[use]`, child events, events replayed before attach, forms paths) uses it. So each
island wires only its own markers, at any nesting depth, and no element is added between parent and child. An
island's slot outside a `@for` passes no data; its fallback content is fixed, picked by the server. A component
without a script places content with no marker.

**Row slots (#1263).** A `<slot name="option" [option]="o" />` inside an island's `@for` is a row template: its
fill, `@slot('option', { option }) { … }`, gives each row's content. Rows the server renders hold it in a slot range,
as any slot content. Rows the browser adds get it from the fill's module: the fill compiled for the browser on its
own (`page.tscl?fill=N`, the page's N-th fill), named in the island's `f` attribute and imported by the loader with
the island's module, before attach. Its `render(data)` returns the content's HTML for the row's slot data; the
island puts it in the row's slot range, so ownership is the same for both kinds of row. A fill module holds the fill
only: it reads the slot's data, the fill author's imports and module constants, never the page's server values (the
compiler says so; pass them through the slot), and in this version it binds no events, state or `[use]`, so the HTML
it returns has no markers to wire. A row slot nobody fills renders its fallback, fixed content, in both kinds of row. The slot range sits in a hole of its own (`<!--[N--><!--[s-->…<!--]s--><!--]-->`, #1961), and the row's wiring renders it again through the fill when the data the slot passes changes (a kept row given a new object), so the fill follows its row.

Every component marks its top-level elements with the class `cl-c-<scope id>`
(the id from its file path; the `cl-c-` class prefix is reserved), merged with
their own `class`. A `<style scoped>` block is wrapped in
`@scope (.cl-c-<id>) to (:is([class^="cl-c-"], [class*=" cl-c-"]):not(.cl-c-<id>) > *) { … }`: its rules
apply inside the component's elements (the top-level element itself is
`:scope`) and to the top-level elements of the components it renders, but not
inside those (Vue's rule: a parent can style a child's outer element, not its
inside). Every component is marked, styled or not, so a scope always stops at a
child component. A component whose top-level element is another component
(#826) passes the class passed to it on to that one's top-level elements (render
option `class`) and, with scoped styles, `cl-c-<id>-r` too; its block is then
`@scope (:is(.cl-c-<id>, .cl-c-<id>-r)) to (…, :scope:is(.cl-c-<id>-r) > *)`, so
its rules reach that root and stop inside it (a limit is matched only strictly
inside the root, hence `:scope`). A page's generated layouts never get it. A static `class="…"` on a component tag is appended to the
component's top-level elements (render option `class`; an island carries it to
the browser in its props as `__cl_class`, for the blocks it re-renders). Other
attribute-like props a component doesn't declare (`id`, `role`, `tabindex`, `hidden`, `lang`, `dir`, `style`,
`data-*`, `aria-*`, and an `@extends` component's element attributes; #463) are rendered on its single root element
by the server (`passed()`, `passedHtml()`). Since 0.38 a passed attribute wins over the one the root writes itself and
is added after the root's own `[...]` (#830 P3/P4); `style` and ARIA id lists merge. An island ships the passed values
its root's own bindings would overwrite in its props as `__cl_attrs` (`shipAttrs()`), so the browser keeps them. A plain
`<style>` and `<style global>` are global, plain CSS (a plain one used to be scoped; it gives no warning). In a
build, a page links one stylesheet with the styles of the components it uses (its layouts', and everything they
reach), in the order dev links them one by one, plus those of components no page reaches (views for `render(name)`);
pages that use the same components share it (#824 P1); client routes share one (their shell links every one's), and the
fragment navigator turns off the `cl-styles-*` sheets a new page doesn't list. Before 0.38 every page linked every
component's.

`@import './x.css'` declares a stylesheet a component needs. Each page links
the stylesheets it imports, directly or through its components (dependencies
first), before the component stylesheet. Client-route shells link every client
page's stylesheets, and the router keeps the head across navigations. A
fragment carries its page's links right after its `<title>`; fragment
navigation adds and waits for any that are missing before the swap.

Form fields carry their paths for the forms engine (`clarusjs/forms`): every
element bound two ways (`[(value)]`, `[(checked)]`) has `data-cl-path="<path>"`,
the binding's path without its first name (`order.customer.email` →
`customer.email`, `order.lines[$index].item` → `lines.2.item`, `value` → ``),
and a component bound with `[(x)]` has `data-cl-path-x="<path>"` on its
`<cl-island>`, one per binding. Inside such a component, a field bound to its own
`@model x` has `data-cl-path="@x"` (or `@x.street`): its path is the island's
`data-cl-path-x`. A field's full path joins the non-empty `data-cl-path` values
of the elements around it, outermost first, with each `@x` replaced that way. In `@for` rows (and wherever the path reads state)
the attribute is kept up to date like any reactive attribute, so every two-way
field in a row has one small effect for it, forms or not. An element bound `[engine]="f"` has
`data-cl-form="<index>"`; the engine sets its own attributes at runtime
(`novalidate`, `aria-invalid`, `aria-describedby`, `hidden` on steps). An element with `[use]="fn"` (#464) has
`data-cl-u="<index>"`: the island calls `fn(element)` when it attaches, and what that returns when the element's
branch, row or island goes. Behaviours like `@clarusjs/ui-primitives`' get their elements this way.
`data-cl-still` (#912 P6), set at runtime on an element, not by the server: `@transition`'s `@for` rows inside it
come and go at once, and none slides, while it's there. `virtualList()` and `virtualGrid()` set it around each
change of the rows in view (rows recycled, not added or removed) and take it off after.
`data-cl-c` (#824) on a `<link rel="stylesheet">`: the sheet holds components' `<style>`s (in a build, one per set of
components a page uses). The server links them after a page's other sheets (the client-route shell too, once all of
theirs are in); after a swap the fragment navigator turns off those the new page doesn't list, and on again those it
does. Marked, not recognised by URL: an app's `assetFileNames` may name them anything, and a layout's own sheet is
never one.

`<cl-head>…</cl-head>`, anywhere in a server-rendered page, holds tags for the
page's `<head>`. The server moves them there before anything else sees the page
(fragments included): a tag with the same key as one already in the head
(`title`, `meta` by `name`/`property`/`charset`/`http-equiv`, the canonical
`link`, `base`) replaces it, others are added. A page's own `<cl-head>` is
compiled as `<cl-head data-cl-page>`: its tags go after its layouts', so they win
whatever the document order. A `<title template>` in it gets the title template;
`template="false"` keeps it as written. Then the plugin's `head` option
applies: `titleTemplate` wraps the document title unless `<cl-head>` set one,
and site `tags` fill only keys the page left unset. `transformHead(head, page)`
from `src/head.ts` runs last. Pages without their own document get a minimal one
first, so every page goes through the same steps. An island's `<cl-head>` is
moved like any other, once, as the server rendered it: its holes and bound
attributes carry no update markers (#1955). It is not applied inside
islands or to pages on client routes, which render in the browser: their shell
gets the site tags, and `#cl-routes` carries the template as `data-title` for the
router to apply to each page's title.

Static parts of the page carry **no markers at all** (apart from the `cl-c-<id>` class on components' top-level elements). Islands are
self-describing, so the loader needs no manifest at runtime and can attach to
islands that arrive later (fragment navigation).

Props are serialized with an XSS-safe serializer. Functions and class
instances as island props are a **compile error**.

### Page data (#837 P1, #836 P2, #838 P4)

A server-rendered page (a fragment too) may end with one data block, written only when it has something in it:

```html
<script type="application/json" id="cl-data">{"t":[[{"id":1,"name":"Ada"},…]],"s":{"cart":[…]},"c":[[["user",7],{"id":7,…}]]}</script>
```

It carries, in the serializer's tagged JSON (`runtime/serialize.ts`, the format of `p` and `s`):

| Field | What |
|---|---|
| `t` | **the table**: values the page's islands share. A prop or state value refers to entry `N` with the tag `{"$cl":"r","v":N}`, anywhere a value can be (a prop, a row, a `Map` value); an entry may refer to an earlier one |
| `s` | **stores** sent to the browser, by key: `state(v, { key: 'cart' })`, as the request left them |
| `c` | **cache seeds**: `[key, value]` pairs given by `seed(query, params, value)` (`clarusjs/fetch/cache`) in `load()` or `<script server>` |

**Hoisting.** The server collects every island's `p` and `s` values while it renders, then writes the page. A prop's
or a state value's whole value (an object or array) goes to the table when its JSON is over 1 KB: written once in JSON,
not escaped into an attribute. After that, the same object anywhere a value can be (another island's prop, a nested
island's, the `state()` made from it, a seed, a sent store) is a reference to that entry, while its JSON is still what
the entry holds: one changed since gets a new entry, and what was given before stays as it was. Small values, and a
part of an entry (`rows[3]`) given on its own, stay inline, as before: a page whose islands get small props has no
block, and an attribute that holds no reference is read exactly as before. Cycles are still refused, with their path. Islands rendered in the browser (client routes,
an island's re-rendered child) and renders outside a request (no `__clScope`) write everything inline.

**Reading.** The loader reads the block before it imports any island module (so a store module finds its value as
it loads). A reference is decoded on each use, into a fresh copy: two islands given one object get equal values, not
the same object, as they did with two inline copies, so one island changing its copy in place never changes
another's. Comparisons of sent props (`__clUpdate`, a `@model` input following its prop) compare what the references
point to, not the reference text: a table index means nothing outside its page.

**Fragments.** A fragment's block sits at the end of its `data-cl-swap` region (else at the end of the fragment), so
it travels with the content it describes. When the navigator swaps it in, its table replaces the page's: the
islands still on the page are either kept across the swap (already attached; their new props, from the fragment, are
read at once) or new (and read the new table). Its stores are ignored once the browser has the store (the browser's
value wins; the first page's block seeds it); its seeds apply as on a first load.

**Stores.** `state(initial, { key })` marks a store as sent: its key is its name in `s`, unique across the app (two
stores with one key, both set in one request, fail its render, naming the key). On the server, `shared(store)` renders the request's value of a
keyed store (an unkeyed one still renders its initial value), and the request's value, when it changed, is written to
`s`. In the browser, `state()` starts a keyed store from the page's value when the block has one; `initial` stays the
author's (`perPage()` resets to it). An unkeyed store is never sent: it renders its initial value, and a server
write to it stays in that request, as before. What is sent to a visitor's page is marked, as a public context key is.

**Seeds.** `seed(query, params, value)` puts `value` in the request's seeds under the query's key for `params`. The
browser times a block's seeds by its own clock, as the block arrives (a server's clock is never compared with a
browser's), and applies them before its next cache look-up or `invalidate()`: an entry is set from a seed when it has
none or its own is older than the block's arrival, so data the server just rendered beats an older answer in the
tab's cache, and a `resource()` on that key starts from it with no request. `stale` counts from the arrival.

### Client routes

A route in `'client'` mode is answered with a shell; the router renders the
page in the browser:

```html
<script type="application/json" id="cl-routes">[{"p":"/tour/[step]","r":"/assets/render/…/_step_-a1b2.js"}]</script>
<script type="module" src="/assets/cl-loader-9c1e.js"></script>
<script type="module" src="/assets/cl-router-4d5e.js"></script>
```

| Part | Meaning |
|---|---|
| `#cl-routes` | the client routes in matching order: `p` is the route as its file names it (`[param]` segments), `r` the URL of the page's browser render module (`render(props)`). `<` is escaped, so the JSON can't close the script |
| `<path>/__data.json` | `[build, props]`: the build's id (as `<meta name="cl-build">` has it; `null` in dev) and the page's props (params plus `load()`), in the island serializer's format. The shell's `#cl-routes` has the same id in `data-build`; a navigation to data of another build loads the page normally (the first render takes it as it is: a cached shell would otherwise reload forever). Written next to the shell at build; served by the handler in dev and on a server |

The router swaps `<body>`, the title and `<html>`'s attributes for the rendered
page (the head and its stylesheets stay), sets the page's own viewport (the
shell has the site's, then the page's own; a page without one gets the site's
back), and calls the loader's attach hook, so islands on a client page work as
anywhere else.

### Fragments

With `fragments: true`, every static and server page also answers at
`<path>/index.frag.html` (a file next to `index.html` for static pages; the
handler for server routes): the page's `<title>` followed by its swap region,
the element marked `data-cl-swap`, or its `<body>` when nothing is marked.
Fragment navigation replaces only that region. The URL, not a request header,
selects a fragment, so it works on static hosts and caches like any file.

| Part | Meaning |
|---|---|
| `data-cl-swap` | the region a fragment replaces (one per page); without it, the body |
| `<path>/index.frag.html` | `<title>…</title>` + the page's stylesheet links + `<meta name="cl-build">` (built sites) + `<link rel="modulepreload">` for what its islands that attach at once import (built sites; #906), which the navigator imports with those islands + the page's keyed head tags (`<meta>` by `name`, not its viewport, or by `property`, and `<link rel="canonical">`; #849 P8), which the navigator puts in for the old page's + the head's own stylesheet links and `<style>`s (a `<cl-head>`'s; #1968), which it adds once and takes away with the page + the swap region's HTML |
| `<meta name="cl-build" content="ID">` | in built pages and fragments: the build's id, a hash of the client entries' URLs. A fragment whose id differs from the page's comes from another deploy: the navigator loads the page normally instead of mixing two builds' modules (#923) |
| `data-cl-persist="key"` | an element kept across swaps: the one already on the page moves into the new region, in place of the new page's element with the same key. Written on a component's tag, it goes on the island's `<cl-island>` (the island moves whole, wiring and all), or on a static component's root element |
| `data-cl-reload` or `rel="external"` on a link (or around it) | the link loads as the browser loads it: no fragment is asked for, and no client route takes it |
| a link to a file (fragment navigation) | a path whose last segment ends in a dot and an extension starting with a letter, other than `.html` or `.htm` (`/feed.xml`, `/guide.pdf`), loads as the browser loads it, with no fragment asked for first. Only the fragment navigator skips these: a client route whose pattern matches the path still takes it (a dotted param, `/users/john.smith`), and an extension starting with a digit (`.7z`) is asked for as a fragment first |

Each static and server page loads the navigation script (`cl-nav`), which
brings the island loader. It intercepts same-site navigations with the
Navigation API, swaps the fragment in and calls the loader's attach hook.

### Page and author attributes

Attributes the runtime sets for CSS and tests to read, and attributes authors write for `clarusjs/forms`. They are part
of the contract like the markers above.

| Part | Meaning |
|---|---|
| `data-cl-ready` / `data-cl-error` on `<cl-island>` | set by the loader once the island attached, or when its attach failed |
| `data-cl-navigating` on `<html>` | while a fragment or client-route navigation runs |
| `<p id="cl-live">` | the loader's polite live region, made on the first navigation: it announces the new page's title |
| `<title data-cl-template>` | a page's own title that still takes the title template (a Markdown page without a layout) |
| `cl-b0`, `cl-b1`… | ids `useId()` makes in the browser (a branch or row it renders); server ids never take this prefix |
| `data-cl-field`, `data-cl-message`, `data-cl-message="form"` | forms: a field's wrapper, where its message is shown, the form-level message box (written by authors) |
| `data-cl-step`, `data-cl-steps`, `data-cl-current` | forms: a step of a multistep form (author), the form that has steps and the step shown (set by the engine) |

### Stability

From 1.0, the frozen tier above changes only additively within a major: a part is added, never renamed or given a new
meaning. The build tier changes in any minor, with a changeset. HTML and the runtime that reads it ship from the same
build. `<meta name="cl-build">` already stops a page from swapping in a fragment with a different build ID (the ID
follows the client build, so a deploy that changes only server-rendered text keeps it, and its fragments still fit).
The router does the same for a client route's `__data.json`. So there is no per-island version marker.

## 6. The runtime

Under 6 KB gzip in total (5,758 B, with child components inside islands measured); its budget is a test, `test/build.test.ts`.

| Module | Job | Runs |
|---|---|---|
| `clarusjs/runtime/server` | `escape`, `escapeAttr`, `island()` | server/build |
| `clarusjs/runtime` signals | `state`, `derived`, `effect` (push-pull, alien-signals-style) | browser |
| `clarusjs/runtime` DOM | `holes`, `text`, `attr`, `on` (one delegated listener per event type) | browser |
| loader (`src/runtime/loader.ts`; not an export: the build injects it, as `/cl-loader.js` in dev) | find `<cl-island>`, `import(src)`, call `attach` | browser |

```mermaid
sequenceDiagram
  participant B as Browser
  participant L as cl-loader (≈20 lines)
  participant C as counter chunk
  B->>B: parse HTML, page visible (no JS needed yet)
  B->>L: load module script
  L->>L: querySelectorAll('cl-island')
  L->>C: import(island.src)
  C-->>L: { attach }
  L->>C: attach(island, JSON.parse(island.p))
  C->>B: wire hole 0, hole 1, click
  Note over B,C: no re-render, no DOM diff, no hydration mismatch possible
```

**State from the server.** The `s` attribute carries the `state()` values the island rendered with. `attach` starts
from them, so an initial value like `Date.now()` isn't recomputed in the browser; `derived()` values are recomputed
from the restored state. Values go through `runtime/serialize.ts` (JSON plus Date, Map, Set, undefined, NaN, ±Infinity,
-0, BigInt; functions, class instances and cycles are rejected with their path). Other locals in `<script>` still run
again in the browser. **Island props and state are public**: they are in the page. Reading server-only globals
(`process`, `Deno`, `Bun`, `require`) in an island's script is a build error.

**Child to parent.** Two DOM events, both from the child island's `<cl-island>`, bubbling and cancelable: `cl:model`
(a `@model` write, `{ name, value }`) and `cl:event` (`emit()` of an `@event`, #442: `{ name, value, reason, event }`).
The parent island listens on the child's region (`model()` / `listen()` in `runtime/dom.ts`), takes only the child its
region binds (not an island nested in it), and stops it there. Cancelling a `cl:event` (`$info.cancel()`) makes the
child's `emit()` return false. No markup is added for either: the region's markers are enough.

## 7. Data flow

### 7.1 Routes and modes

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'

export default defineConfig({
  plugins: [clarusjs({
    routes: {
      '/blog/*':    'static',   // HTML at build time
      '/account/*': 'server',   // HTML per request
      '/app/*':     'client',   // HTML in the browser
    },
  })],
})
```

Pages are files: `src/pages/users/[id].tscl`. The route's loader, if any, is
the sibling `src/pages/users/[id].load.ts`. A separate file makes "this runs
outside the template" visible from the file tree.

```ts
// src/pages/users/[id].load.ts
import type { LoadContext } from 'clarusjs/server'
export async function load({ params, request }: LoadContext) {
  return { user: await db.users.find(params.id) }   // must match the page's inputs
}
```

`clarusjs check` checks the return type against the page's inputs (for a `load`
exported as a function, a `const`, or in an `export { … }` list): a returned value of
the wrong type is a check error. An input the loader leaves out isn't reported, as
the check compares with `Partial<Inputs>`.

### 7.2 One loader, three timings

```mermaid
sequenceDiagram
  autonumber
  participant Build as vite build
  participant H as fetch handler
  participant Ld as load()
  participant R as render()
  participant U as Browser

  rect rgb(235, 245, 255)
  Note over Build,R: static route — at build
  Build->>H: fetch(new Request('/blog/hello'))
  H->>Ld: load({ params })
  Ld-->>H: data
  H->>R: render(data)
  R-->>H: HTML
  H-->>Build: Response → dist/blog/hello/index.html
  end

  rect rgb(240, 255, 240)
  Note over H,U: server route — per request
  U->>H: GET /account
  H->>Ld: load({ params, request })
  H->>R: render(data)
  H-->>U: HTML (+ island scripts if any)
  end

  rect rgb(255, 245, 235)
  Note over H,U: client route — in the browser
  U->>H: GET /app/anything
  H-->>U: app shell + client router
  U->>U: router matches /app/settings
  U->>H: GET /app/settings?_kv=data
  H->>Ld: load({ params, request })
  Ld-->>U: JSON data
  U->>U: mount page with data (DOM program, no markers needed)
  end
```

The page component never knows which of the three happened. It only sees
its typed `@input`s.

**Mode guard:** a loader always runs on a server or at build, even for
`client` routes (the browser calls it over HTTP). So secrets in loaders are
safe in every mode, and clarusjs never needs a "server-only" annotation.

## 8. State

| Kind | How | Lives |
|---|---|---|
| Component state | `state()`, `derived()` in `<script>` | one island instance |
| Shared client state | a `.ts` module exporting `state()` values, imported by islands | the browser tab |
| Request data | loader return → `@input` | one request (server) |
| Server-to-client hand-off | island props, serialized into `p` | the HTML |
| Sent stores | `state(v, { key })`: the request's value, in the page's data block (§5, Page data) | the HTML, then the tab |

Shared state is plain module state, no store library:

```ts
// src/stores/cart.ts
import { state } from 'clarusjs/runtime'
export const cart = state<Item[]>([])
```

A server keeps modules alive across requests, so a store would carry one
visitor's values to the next. Two rules stop that. `shared(store)` in an island
renders a copy of the store's initial value. Any other server read or write of
a store goes through the request's own map (an `AsyncLocalStorage` in
`server/handler.ts`, reached by `runtime/signals.ts` through `__clScope`): a
write lands in that request only, and a request's first read takes a deep copy
of the store's shared value (plain objects, arrays, `Map`, `Set`, `Date`; a
class instance or function in it stays shared, frozen). Modules the handler loads (pages, loaders,
guards, endpoints) load outside the request, so a store set as its module loads
is everyone's. A `derived()` store on the server is computed on read. The
browser build drops the branch (`import.meta.env.SSR` is false there).

## 9. Navigation and routing

```mermaid
flowchart LR
  A[link click] --> Q{this page's navigator}
  Q -- "fragment navigator<br/>(static / server pages, fragments: true)" --> F["fetch &lt;path&gt;/index.frag.html"]
  F --> B{"ok, same cl-build,<br/>same kind of region?"}
  B -- yes --> SW["swap the data-cl-swap region (or &lt;body&gt;),<br/>keep data-cl-persist elements"]
  B -- no --> L[load the page normally]
  SW --> AT["loader attaches the new &lt;cl-island&gt;s"]
  Q -- "client router<br/>(client-route shell)" --> RT["match the #cl-routes table"]
  RT --> LD["fetch &lt;path&gt;/__data.json"] --> MT["render, swap &lt;body&gt;, attach"]
```

Both navigators share one guard (`runtime/navigate.ts`): it takes over same-origin navigations through the Navigation
API, and a browser without it loads pages normally. The parts they read are in §5 (Fragments, Client routes).

- **`static` and `server` pages**, with `fragments: true`: each page loads the fragment navigator (`cl-nav`, which
  brings the loader) and also answers at `<path>/index.frag.html`: a file beside `index.html` for static pages, the
  handler for server pages. The URL selects the fragment, not a request header, so it works on static hosts and
  caches like any file. The navigator swaps the page's `data-cl-swap` region (or its `<body>`), sets the title and
  `<html lang>`/`dir`, replaces the head's description, canonical and other keyed tags with the new page's, adds any missing stylesheets first, and moves each `data-cl-persist="key"` element into the new
  page as it is. It loads the page normally instead when the fragment fails, is a redirect, carries another build's
  `<meta name="cl-build">`, or would swap a body for a marked region. Without `fragments`, links load pages normally.
- **Islands re-attach on their own** after a swap: the loader attaches the new region's islands and releases those
  that left. You never write an `onLoad` hook.
- **`client` routes**: the shell ships the router, and only shells do. Between a client route and any other page,
  the browser loads the page (the server answers a client route's fragment address with 404).
- **Budgets** (`packages/clarusjs/test/modes-build.test.ts`): the client router at most 2,520 B gzip, the
  fragment navigator script at most 2,092 B gzip.

## 10. Vite integration

One plugin. It's a thin adapter around the compiler.

```mermaid
flowchart TD
  subgraph Plugin["clarusjs/vite"]
    T["transform (filter: id /\.tscl$/)<br/>this.environment.config.consumer"]
    V["virtual modules<br/>virtual:clarusjs/server-entry<br/>virtual:clarusjs/routes"]
    D["configureServer<br/>dev middleware → runner.import(server-entry)"]
    B["buildApp<br/>client → server → prerender → manifest"]
    HMR["hotUpdate<br/>style update, island swap, soft reload"]
  end
  T -->|consumer = server| SR["render module"]
  T -->|consumer = client| CL["attach module (stateful only)"]
```

| Hook | What clarusjs does |
|---|---|
| `transform` | Compile `.tscl`. Server environment gets `render`, client environment gets `attach`. Hook filter means Rolldown never calls into JS for other files |
| `resolveId`/`load` | Virtual modules: the server entry (route table + handler) and the route list |
| `configureServer` | Dev: turn the Node request into a `Request`, call the handler loaded via `runner.import()`, so server code gets HMR |
| `buildApp` | Build client (with `build.manifest`), build server, call the handler for every `static` route, write `clarusjs-manifest.json` |
| `hotUpdate` | Dev: a style-only edit updates the component's stylesheet; an island swaps itself in place; anything the server sees re-renders the page and morphs it in place (soft reload, §10.3) |

Targets Vite 8 (Rolldown). Minimum Vite 6.3 (hook filters). Files are
emitted with `this.emitFile`, never by mutating the bundle.

### 10.1 Build sequence

```mermaid
sequenceDiagram
  participant V as vite build
  participant CB as client build
  participant SB as server build
  participant P as prerender
  V->>CB: entries = stateful components + loader + router (if client routes)
  CB-->>V: .vite/manifest.json (chunks, css, imports)
  V->>SB: server entry, manifest inlined
  SB-->>V: dist/server/index.mjs  (export default { fetch, routes })
  V->>P: for each static route: fetch(new Request(url))
  P-->>V: dist/client/**/index.html
  V->>V: write dist/clarusjs-manifest.json
```

### 10.3 Dev updates (HMR)

What the browser gets after an edit in `vite dev` (`src/vite/hmr.ts`, `runtime/hot.ts`, `runtime/dev.ts`):

- **Style only** (#728): an edit that changed only the CSS in a component's `<style>` updates its stylesheet
  (`x.tscl.css`). No markup changes, nothing else runs.
- **Island swap** (#53): an island's dev module accepts its own updates and calls `swap()`, which fetches the page,
  gives each copy of the island its new HTML and module, and carries its state (and nested islands') by name.
- **Soft reload**: any edit the server's modules see (a page, a layout, a component, a loader, a Markdown page, a
  `+layout.tscl` or component added or removed) re-renders the page, and the dev script morphs it in place.

The dev script (`/cl-dev.js` → `runtime/dev.ts`) is written first in `<head>` of every HTML page by the dev server's
middleware only (never the handler, a build or preview). It records what the server sent (each node's attributes and
text, each island's `outerHTML`) and registers its tab (`clarusjs:soft` over Vite's socket). The server sends registered
tabs `clarusjs:reload` with `{ t, islands }` (`t`: the edit's timestamp, the same as the island modules' `?t=`, so the
soft reload and the swaps share one render; `islands`: the self-accepting client modules Vite will swap). Other tabs
(Vite's error page, one still loading, one opted out with `localStorage['clarusjs:full-reload']`) get `full-reload`.
The event is sent from the hook, before Vite tells the SSR runner: that's safe because Vite's watcher invalidates the
changed module and its importers in every module graph before any `hotUpdate` hook, and the runner fetches the code
again for invalidated modules (`test/vite/hmr.test.ts` pins it, with a slow plugin after clarusjs).

The morph keeps nodes: children match by `id` or `data-cl-persist`, else in order by kind; a node moves only when out
of place. Attributes are three-way (written only where the new render differs from what was served), so what a visitor
or a script changed stays, and form fields keep typed text through the browser's dirty flags. Nodes a script added are
never touched. An island is left to its swap, kept when its markup is unchanged, or replaced with its state carried.
In `<head>`, stylesheets are keyed by URL without `?t=` and load before the body changes. A navigation's swapped-in
content counts as served (the dev script wraps `__clAttach`). It reloads instead for a client-route shell, a redirect,
another status, a non-HTML answer, an added or changed running script, an island that fails to attach, or any error.
Swaps and soft reloads run one at a time (`queue` in `hot.ts`). The HTML contract is unchanged: the dev script only
reads existing markers.

### 10.2 Route manifest

Plain JSON, one entry per route. This is what `clarusjs explain` reads.

```json
{
  "/users/[id]": {
    "mode": "server",
    "loader": { "file": "src/pages/users/[id].load.ts", "runs": "per request" },
    "islands": [{ "name": "counter", "chunk": "assets/counter-3f2a.js", "bytes": 612 }],
    "js": { "total": 1840, "files": ["assets/cl-loader-9c1e.js", "assets/counter-3f2a.js"] },
    "css": ["assets/users-1b2c.css"]
  }
}
```

## 11. Server integration

The server build exports one standard handler:

```ts
// dist/server/index.mjs
export default { fetch(request: Request): Promise<Response> }
```

That shape runs unchanged on Bun, Deno and Cloudflare Workers, and on Node
through a tiny adapter (`srvx`, Hono, or ~20 lines). Any existing backend can
mount it:

```ts
// Node, no framework
import { serve } from 'srvx'
import app from './dist/server/index.mjs'
serve({ fetch: app.fetch, port: 3000 })
```

```ts
// inside an existing Hono / Express-like app: mount on a path
app.all('/app/*', (c) => kv.fetch(c.req.raw))
```

Static-only sites need no server at all: deploy `dist/client/`.

## 12. TypeScript support

One code generator, three hosts.

```mermaid
flowchart LR
  SRC[".tscl"] --> GEN["type emitter<br/>(pure: .tscl → virtual TS + span mappings)"]
  GEN --> CLI["clarusjs check<br/>writes .clarusjs/virtual/*.ts<br/>runs tsc --noEmit<br/>maps errors → file.tscl:line:col"]
  GEN --> CM["TS 7.1 content mapper<br/>editor hover / completion / errors<br/>(later)"]
  GEN --> VOL["Volar plugin for TS 6 editors<br/>(only if asked)"]
```

Template → virtual TS, Angular-style:

| Template | Virtual TS |
|---|---|
| `@input user: User` | `export interface Inputs { user: User }` |
| `{{ user.name }}` | `'' + (user.name);` |
| `@if (user.admin) { … }` | `if (user.admin) { … }` (narrowing works) |
| `@for (u of users) { … }` | `for (const u of users) { … }` |
| `<badge [label]="x" />` | `__cl_component(Badge, { label: x });` |
| `(click)="add()"` | `($event: MouseEvent) => { add() };` |
| `let count = state(0)` | `let count = state(0)` with `state<T>(v: T): T` |

Typed `render('users/show', data)` (from `clarusjs/views`) comes from a
generated `.clarusjs/views.d.ts` that adds each view to the `Views`
interface. A page's `load()` is typed with `LoadContext` from
`clarusjs/server`; `clarusjs check` checks what it returns against the page's
inputs. Errors TypeScript can't see (unknown component, `(click)` in a
stateless component) come from the compiler, in the same `file:line:col`
format.

## 13. AI agents and humans reading the same things

clarusjs is explainable by producing artifacts, not by special AI features:

| Artifact | Who reads it |
|---|---|
| Readable compiled output in `dist/` | anyone debugging |
| `clarusjs-manifest.json` | tools, CI budgets, agents |
| `clarusjs explain <route> [--json]` | humans (text), agents (JSON) |
| `clarusjs check [--json]` | humans, CI, agents (tsc-style lines) |
| `docs/architecture.md` (this file) | anyone new |
| `llms.txt`, MCP server over `check`/`explain` | agents **(later)** |

Example:

```
$ clarusjs explain /users/42
/users/[id]  mode: server
  loader     src/pages/users/[id].load.ts — runs per request on the server
  render     src/pages/users/[id].tscl     — runs per request on the server
  islands    counter (612 B) — attaches in the browser at load
  static     h1, layout — HTML only, 0 B JS
  total JS   1.8 KB (loader 0.4 KB + counter 0.6 KB + runtime 0.8 KB)
```

### Devtools (#1647)

`@clarusjs/devtools` shows a running app from the inside while `vite dev` runs: its routes and where each part runs, the components on the page and their islands, and (later) requests and their trace. It is a dev dependency and its own Vite plugin, `clarusjsDevtools()`, placed next to `clarusjs()`:

- **Data** comes from the `clarusjs` plugin's `api` (routes, endpoints, the page graph, scope ids to files), which the devtools plugin reads. `clarusjs` gains no option and no dependency for it.
- **Transport** is Vite's HMR channel with custom events (`clarusjs:devtools` for requests, `clarusjs:routes` when the route list changes). Nothing else listens on a port.
- **In the page**, the dev server injects one script (where it injects `@vite/client`) when the devtools plugin is present: a toggle button and an element picker. The picker is plain DOM code in a shadow root and doesn't use the app's runtime. Everything else it needs is already in the HTML: `cl-c-<id>` classes on every component, and `<cl-island c src p s a>` with `data-cl-ready` or `data-cl-error`. The HTML contract (§5) doesn't change.
- **The panel** is a clarusjs app, prebuilt into the package and served at `/__clarusjs/devtools/` in a same-origin iframe, so its CSS, scripts and islands stay apart from the page's loader. It reaches the page only through the bridge (`src/bridge.ts`, `window.__clarusjsDevtools`, set by `src/ui.ts`): plain data in and out, the page's answers as promises, events through `on()`. The page reads its own DOM (the component tree, the head) and names each node by an id, so no element crosses over. A panel in another window, such as a browser extension's, can then use the same bridge through messages.

Rules, each a test:

1. Everything is `apply: 'serve'`. The RPC, the panel and the injected script don't exist in `vite build`, `vite preview`, `clarusjs serve` or an adapter, and no devtools string is in a built asset or `dist/server` (`test/build.test.ts`).
2. The RPC is read-only and answers only with files under the project root.
3. Requests the panel makes to the app (the endpoint runner) are same-origin `fetch`es: it can do nothing the page itself couldn't.
4. The runtime and site byte budgets don't change: devtools code never goes through the loader or router entries.

## 14. Package layout

A pnpm workspace, versioned and published with changesets. One framework package to start, with subpath exports;
it splits into `@clarusjs/*` packages (compiler, runtime, vite) by moving folders under `packages/` once there's a reason.

```
packages/
  clarusjs/
    src/
      compiler/   parse.ts ir.ts script.ts emit-server.ts emit-client.ts shared.ts
      runtime/    signals.ts dom.ts loader.ts server.ts
      server/     handler.ts
      vite/       plugin.ts node.ts
    test/
examples/
  counter/        private app, depends on clarusjs: workspace:*
.changeset/
```

| Export | Contents |
|---|---|
| `clarusjs/compiler` | `compile()` |
| `clarusjs/runtime` | signals + DOM attach (browser) |
| `clarusjs/runtime/server` | escape, island |
| `clarusjs/server` | `createHandler()` |
| `clarusjs/vite` | the plugin |

Runtime dependencies: `acorn` (compiler only); `vite` is a peer dependency. Nothing ships to the browser
except clarusjs's own runtime. In the repo, `exports` point at `src/*.ts`; the published package is the compiled
`dist/` (JS + `.d.ts`), swapped in from `publishConfig.exports` when packing. Releases: see RELEASE.md.

## 15. Decisions so far

| Decision | Choice | Alternatives considered |
|---|---|---|
| Compiler language | TypeScript, string in / string out, ESTree types | Rust on Oxc (later, only if profiled); Go (no TS 7 API, Astro left it) |
| Compile strategy | Two emitters (server string, client attach) from one IR | Ship IR as JSON + shared interpreter: bigger runtime, compiler does less |
| JS parser | `acorn` | `oxc-parser`: slower than acorn without experimental raw transfer; Vite's `this.parse` ties compiler to Vite |
| Hydration | Attach to markers, never re-render | Full hydration (mismatch bugs), resumability (Qwik's `$` mental model) |
| Mode selection | Explicit glob table | Inferred from code (Next.js): can't be read or explained |
| Navigation | Server fragments + auto re-attach; client router only for `client` routes | Global SPA router |
| Type checking | Virtual TS + `tsc` via CLI first | Full language server first |

## 16. POC scope

Proves: one page rendered on the server, static `<h1>`, one `<counter>`
interactive in the browser, the counter's chunk + loader as the only JS.

In: parser (elements, text, `{{ }}`, `@input`, `<script>`, `(click)`,
`[prop]`), signal rewrite (`state`, `derived`, `++`, `=`, `+=`), both
emitters, runtime, Vite plugin (dev SSR via `runner.import`), fetch handler,
one test asserting the page's scripts are exactly loader + counter.

Out (designed for, later): `@if`/`@for`, slots, layouts, `clarusjs check`,
modes/loaders/SSG, manifest, `explain`, fragments, router, HMR beyond full
reload, content mapper, MCP.

## 17. Later stages

The plan the POC started from. Stages 1 to 3 have shipped; stage 3's persistence is `data-cl-persist` (§5).

1. `@if`/`@for` with block markers, nested islands, state serialization, `clarusjs check` + `views.d.ts`.
2. Route modes, loaders with type contracts, `buildApp` prerender, `clarusjs-manifest.json`, `clarusjs explain`.
3. Fragment navigation, auto re-attach, `data-cl-persist`, client router, lazy attach with event replay.
4. TS 7.1 content mapper (editor support), `llms.txt`, MCP server.
5. Only if profiling demands: `oxc-parser` or a Rust compiler core.

## 18. Open questions

1. Lazy attach triggers (`idle`, `visible`, `interaction`): opt-in attribute on
   the component tag, or a default? (Stage 3.)
2. Do client-mode pages reuse the server-emitted render path for the shell,
   or always mount fresh? (Stage 2–3.)
3. Layout syntax: `@layout('…')` from `.kick`, or nested layout files per
   directory? (Stage 2.)
