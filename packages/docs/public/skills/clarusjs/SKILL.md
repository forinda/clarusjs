---
name: clarusjs
description: Write and check clarusjs components (.tscl files): template syntax, islands and state, pages and data loading, and the clarusjs check loop. Use when creating or editing .tscl files or a clarusjs app.
---

## clarusjs

This app is built with [clarusjs](https://clarusjs.com): `.tscl` components compiled to HTML on the server, plus small
islands of JavaScript only for components whose `<script>` runs code or that do browser work (see Islands and state).
Vite runs it (`vite`, `vite build`).

### Where things go

- `src/pages/`: one `.tscl` (or `.md`) file per route. `index.tscl` is `/`, `guide/intro.tscl` is `/guide/intro`,
  `users/[id].tscl` is `/users/:id`.
- `src/pages/x.load.ts` next to a page: `export async function load({ params, request })` returns the page's inputs;
  `export function entries()` lists a dynamic route's pages for a static build.
- `src/pages/+layout.tscl` (or a folder's): the layout around every page under it, a component with a `<slot />` where
  the page goes. A page can also wrap itself in a layout it imports.
- `src/pages/members/+guard.ts`: `export function guard({ locals, url }: GuardContext)` runs before every page and
  endpoint under its folder (outer folders first). Return a `Response` (`redirect('/sign-in')`, or
  `error(403)` for the site's `403.tscl` at 403, from `clarusjs/server`) to answer instead; return nothing to go on. The routes it guards must be `'server'` (in
  `vite.config.ts`, `routes: { '/members/*': 'server' }`): a page built once can't be guarded per visitor.
- `src/pages/api/items.ts`: an endpoint, at its file's route: `GET`, `POST`, `PUT`, `PATCH`, `DELETE` exports, each a
  `defineHandler()` from `clarusjs/server`. Its schemas (Zod, Valibot: any Standard Schema) check `params`, `query` and
  `body` before it runs (a refusal answers 400 with the issues), and what it returns is sent as JSON. Secrets stay here.
  For uploads, `files: { field({ filename, type, stream }) { … } }` streams each file to its handler as it arrives;
  `bodyLimit` (1 MB by default) raises the cap. `fail(400, { errors: { field: 'message' } })` answers with field errors.
  A page's own form POST goes in its `.load.ts`, as `export const POST = defineHandler(…)`.
  `export const POST = defineHandler({ body: z.object({ title: z.string() }) }, ({ body }) => ({ item: save(body) }))`
- `src/components/`, `src/layouts/`: components. `x.load.ts` next to a component loads its own data the same way.
- `src/stores/`: state shared between islands (`.ts` modules exporting `state()` values).
- How each route renders is set in `vite.config.ts`: `clarusjs({ routes: { '/account/*': 'server' } })`. Routes are
  static (built once) by default.

### A component

```tscl
@import siteBadge from './site-badge.tscl'
@import { site } from '../site.ts'

<script lang="ts">
  const { title, count = 0 } = defProps<{
    /** The section's heading. */
    title: string
    /** Where the counter starts. */
    count?: number
  }>()
  let n = state(count)
  const double = derived(() => n * 2)
  function add() {
    n++
  }
</script>

<section>
  <h2>{{ title }} <site-badge [label]="site.name" /></h2>
  <button type="button" (click)="add()">Clicked {{ n }} times ({{ double }})</button>
  @if (n > 3) {
    <p>That's a lot.</p>
  } @else {
    <p>Keep going.</p>
  }
</section>
```

- `{{ expr }}` prints a value, escaped. `[attr]="expr"` binds an attribute or a component input;
  `attr="a {{ b }}"` interpolates.
- A component declares its API in `<script lang="ts">`. `defProps<T>()` declares its inputs, from a type (JSDoc
  included): `const { title, count = 0 } = defProps<T>()`, or `const props = defProps<T>(() => defaults)` read as
  `props.title`. Inputs are read-only: copy one into `state()` to change it.
- `(event)="code"` handles an event, with `$event`. `[(value)]` binds a form field two ways (`[(checked)]` for a
  checkbox). A component's own two-way input is `let open = defModel<boolean>(() => false)`, bound by its parent with
  `[(open)]`. What it tells its parent: `const emit = defEvents<{ pick: string }>()`, then `emit('pick', id)`, heard
  with `(pick)="…"`.
- Without a script, `@input name: Type`, `@model name: Type` and `@attrs input` lines declare the same things. Write the
  script form; `clarusjs migrate` converts old components.
- `@for (item of items; track item.id) { … } @empty { … }`: always `track` a unique key.
- `<slot />` and `<slot name="x">` receive content; `@slot('x') { … }` fills a named one.
- `{{-- … --}}` is a template comment.
- A component renders one root element: what a parent passes (attributes, `class`, `(event)`) lands on it. When the
  root is a wrapper (an `<input>` inside a `<div>` with its label), take its attributes with
  `const attrs = defAttrs<'input'>()` and place them with `<input [...]="attrs" />`; a passed `class` and `(event)`
  bindings still land on the root. Every name the parent writes that isn't a prop passes, attribute
  values only (a string, number or boolean; `style` may be an object): a value the component reads, or an object or a
  function, is a prop. The type argument (a tag, `HTMLInputElement`, or any type, imported too) types the parent's tag
  for `clarusjs check`. Without a script: `@attrs input` and `[...]="$attrs"`. Several
  elements at the top (head tags, hidden inputs and an element with a static `hidden` don't count), a root
  `<fragment>` or a lone root `<slot />` (neither renders an element), or an `@for`, `@await` or text at the top: a
  compile error (CL0049); `clarusjs migrate --write` wraps them in a `<div>` (an empty root `<fragment />` it leaves:
  replace it by hand). Inside the root, `<fragment>` groups elements without one (it renders only its children and
  takes no attributes).

To pick components at runtime (widgets from settings, a generated layout), build them in server code with `h(name,
props, children)` from `clarusjs/views` (a component's path or a tag), return the result from `load()` and put it in
the template with `{{ }}`. It's server only: not in island scripts, not in an island's props.

### Islands and state

- A component is an island (it ships JavaScript and runs in the browser) when its `<script>` runs code: `state()`, or
  any statement besides imports, types, `defProps()`, `defContext()` and `defAttrs()` (even `const x = 42`). Browser work in the
  template makes one too (an event handler, a two-way binding, `[use]`), and needs a `<script>`: an empty one, or one
  with only imports, is enough; without one it's a compile error. `defModel()` always makes an island. A script that
  only declares, with no browser work, ships nothing. Keep state to the components that need it.
- `let x = state(value)` is reactive state; read and write it as a plain variable (`x++`, `x = [...x, y]`).
  `derived(() => …)` computes from it. `shared(store)` gives a local name to a store's state.
- A store kept across page loads: `persist(state('light'), 'theme', { storage: 'cookie' })` from `clarusjs/persist`
  (a cookie lets the server render it). A store for one page only: `perPage(state(…))` from `clarusjs/navigation`.
- A store the server sets for the page: `state(null, { key: 'user' })`; the request's value is rendered and sent in
  the page's data block. A query's answer for the browser's cache: `seed(query, params, value)` from `clarusjs/fetch/cache`,
  in `load()`.
- Change a state's arrays and objects in place in a script or handler (`items.push(item)`, `form.name = name`,
  `todos[i].done = true`): the compiler writes the copy. In a `.ts` module, assign a new value with `set()`.
- `attach="visible"` (or `idle`, `interaction`) on an island's tag loads its JavaScript later.

### Waiting on a promise

In an island, `@await` shows a promise's states. The server renders the pending branch; the browser swaps in `@then`
or `@catch` when it settles, and starts again when what the promise reads changes.

```tscl
<script lang="ts">
  let page = state(1)
  const items = (n: number) =>
    fetch(`/api/items?page=${n}`).then((r) => {
      if (!r.ok) throw new Error(`${r.status}`) // a 404 or 500 resolves too: @catch shows it
      return r.json()
    })
</script>
<section>
  @await (items(page)) {
    <p>Loading…</p>
  } @then (list) {
    <p>{{ list.length }} items</p>
  } @catch (e) {
    <p>Couldn't load them.</p>
  }
  <button type="button" (click)="page++">Next page</button>
</section>
```

For data the page needs when it loads, use `load()` on the server instead.

### Calling the server

Islands call endpoints with `clarusjs/fetch`, never a hand-written `fetch()`:

- `api('/api/items', 'POST', { body })` calls one by its route, typed from its schemas (a wrong route, method or body is
  a type error). A refusal throws a `ResponseError` whose `data` holds the issues.
- `action((input, { signal }) => api(…))` gives a call its state for the template: `run()`, `pending`, `error`,
  `result`; a second click while one runs shares it. `resource()` is the same for data read on load, cached by key.
- `upload(url, { body: file, onProgress })` sends a file with its progress.
- Data several islands read: define it once with `query('user', (id: number, { signal }) => api(…))` from
  `clarusjs/fetch/cache`, then `user.resource(() => id)`, `user.setData(id, …)`, `user.invalidate()`.

### Forms

`form()` from `clarusjs/forms` checks a form: the browser's constraints (`required`, `type="email"`…) and a schema
(Zod, Valibot: any Standard Schema), with each error shown next to its field once it was left or after a submit.

```tscl
<script lang="ts">
  import { form } from 'clarusjs/forms'
  import { api, type ResponseError } from 'clarusjs/fetch'
  let signup = state({ email: '' })
  let failed = state('')
  const f = form(signup, {
    submit: async (values) => {
      failed = ''
      try {
        await api('/api/signup', 'POST', { body: values })
      } catch (e) {
        // The endpoint's fail(409, { errors: { email: 'Taken' } }) goes next to its field. A failed request (a 503, no
        // network) goes above the form: a field error would block sending the same values again.
        const errors = ((e as ResponseError).data as { errors?: Record<string, string> } | undefined)?.errors
        if (errors) return { errors }
        failed = "Couldn't sign up. Try again."
      }
    },
  })
</script>
<form [engine]="f">
  <p role="alert">{{ failed }}</p>
  <div data-cl-field>
    <label for="email">Email</label>
    <input id="email" type="email" required [(value)]="signup.email" />
    <small data-cl-message></small>
  </div>
  <button>Sign up</button>
</form>
```

Put the message after the `<label>`, not inside it, or it becomes part of the field's name. Without a `submit`
option, a valid form is sent as usual, to its `action`. Steps (`[data-cl-step][id]` sections, `f.next()`) make a
multistep form.

### Before building a widget

`@clarusjs/ui-primitives` has accessible dialogs, menus, comboboxes, tabs, toasts, date fields, sortable and virtual
lists and table helpers, keyboard and focus included: look there before building one. Environment variables: server
code reads `process.env`, the browser only `import.meta.env.VITE_*`; declare them in the plugin's `env` option (or a
`defineEnv()` contract from `clarusjs/env`) so a missing one fails the build.

### Styles

`<style scoped>` styles the component's own elements and stops at the rest of the page (the browser's `@scope`). A
class on the top-level element is styled as written: `.card` below is the `<article>` itself.

```tscl
<article class="card"><slot /></article>

<style scoped>
  .card {
    padding: 1rem;
    border: 1px solid #ddd;
  }
</style>
```

A plain `<style>` is global. Stylesheets imported with `@import './x.css'` go through Vite.

### Navigation and the URL

Islands import from `clarusjs/navigation`:

- `navigate(url, { replace, state, scroll })` and `back()` move like a link and the back button; `abort()` stops one.
  `beforeNavigate((to, nav) => nav.cancel())`, `afterNavigate`, `onNavigateError` hook in.
- `shared(currentUrl)` is the current URL and `shared(searchParams)` its query, as stores (`null` on the server).
- `setSearch({ q: 'shoes', page: null })` changes the query: `null` removes a key, it replaces the history entry and
  keeps the scroll position by default (`{ replace: false }` adds an entry, `{ scroll: true }` goes to the top).
  `navigate(url, { scroll: false })` keeps it too. `navigationState()` reads the `state` a navigation passed.
- `viewTransitions()`, called once from any island, runs page changes as view transitions; style them with
  `::view-transition-old(root)` / `::view-transition-new(root)`.

### Animations

What `@if` and `@for` insert animates in with CSS alone, no JavaScript: give the element a `transition` and its
starting look in `@starting-style`. It also runs for what the server rendered, on page load. To animate leaving too,
wrap an island's `@if` in `@transition ('fade') { @if (open) { … } }`: Vue's classes (`fade-enter-from`,
`fade-enter-active`, `fade-leave-to`…) are added, and the old branch is removed once its transition ends. Options:
`{ mode: 'out-in' | 'in-out', appear, duration, css: false }` and Vue's hooks (`onEnter(el, done)`…). It wraps one
`@if` or one `@for`, in an island only: around a `@for`, rows enter and leave, and rows that move slide into
place with a `-move` class (`.list-move { transition: transform 0.3s }`). Don't confuse it with view transitions (`viewTransitions()` from
`clarusjs/navigation`): those animate the whole page on navigation, `@transition` an element inside it. Under
`prefers-reduced-motion: reduce`, drop the movement and keep fades.

```css
.panel { transition: opacity 0.3s, translate 0.3s; }
@starting-style { .panel { opacity: 0; translate: 0 8px; } }
```

### Rich text

For rich text, put `@clarusjs/editor`'s parts together; don't wrap a React editor in an island. `<editor-field>`
(`@import editorField from '@clarusjs/editor/components/field.tscl'`, with `attach="interaction"` and an `[id]`) is a
textarea until focused, then the editor: bind `[(value)]` (ProseMirror JSON, or HTML with `[format]="'html'"`) and
handle `(send)` and `(files)`. The other parts name it with `[field]="'that id'"`: `<editor-toolbar>` with
`<editor-tool command="bold">`, `<editor-suggestions char="@">` (answer `(search)` with `$event.respond(people)`), `"/"`
with `[commands]`, `":"` for emoji, `<editor-count>`, `<editor-send>`, `<editor-files>`. On the server, check what's
sent before storing it: `validate(body, composerExtensions(), { format: form.get('<name>-format'), maxLength })` from
`@clarusjs/editor/server`; show stored values with `renderHTML()`, or in the browser with the `content` behaviour.

### Tag names

A camelCase or PascalCase import name also works as a kebab-case tag: `@import userCard from './user-card.tscl'` (or
`UserCard`) is `<user-card>`. Give components multi-word names: one-word names (`Button`) have no kebab form, so they
never take an HTML element's place. Files in `src/components/` named in kebab case are used without an import.

### Tests

Tests sit next to what they test, in `src/**/*.test.ts`, run by Vitest with its settings (`test: { include }`) in
`vite.config.ts`. In Vitest's default `node` environment, `import { render } from './x.tscl'` gives the HTML the
component renders: `await render(props, slots)`, then check the string. An island's clicks and typing are tested in
Vitest too, in a DOM environment (happy-dom): `render(component)` from `clarusjs/testing`, given `x.tscl?render`,
attaches its islands as a page does (nested ones too), with `emitted()`, `models()` and `cleanup()`. Test pages and endpoints by building once
(`createBuilder().buildApp()` from `vite`) and calling `fetch(new Request(url))` on `dist/server/index.mjs`'s default
export. Test the built site in Playwright (`vite build && vite preview`, not the dev server), and wait for an island's
`<cl-island>` to have `data-cl-ready` before clicking in it. Guide: https://clarusjs.com/guide/testing

### Check your work

Run `npx clarusjs check` after editing `.tscl` files, and fix what it reports before calling the work done: it
type-checks templates and scripts (`file.tscl:line:col`) and runs the template lint rules (images without `alt`,
labels without a field, unused inputs…). With the clarusjs MCP server (`npx @clarusjs/ai mcp`), use its `check`,
`compile` and `docs_search` tools.

Most diagnostics have a code (`CL0004`), and their message says what to do. When the fix isn't plain, read the code's
explanation: why the rule exists, a wrong and a right example. Run `npx clarusjs explain CL0004`, or call
the MCP server's `explain` tool with that code. Fix it, then run check again.

Docs: https://clarusjs.com/guide/getting-started · syntax: https://clarusjs.com/reference/template-syntax · all of
it for agents: https://clarusjs.com/llms-full.txt

### Common mistakes

These fail to compile, with `file.tscl:line:col` and a message that says what to do:

```tscl wrong
@if loggedIn {<p>Hi</p>}
```

```tscl right
<script lang="ts">
  const { loggedIn = false } = defProps<{ loggedIn?: boolean }>()
</script>
<header>
  @if (loggedIn) {
    <p>Hi</p>
  }
</header>
```

A prop belongs to the parent: it is read-only. Copy it into state to change it.

```tscl wrong
<script lang="ts">
  const { count = 0 } = defProps<{ count?: number }>()
  function add() {
    count++
  }
</script>
<button type="button" (click)="add()">{{ count }}</button>
```

```tscl right
<script lang="ts">
  const { count = 0 } = defProps<{ count?: number }>()
  let n = state(count)
  function add() {
    n++
  }
</script>
<button type="button" (click)="add()">{{ n }}</button>
```

An event handler that changes something needs that state declared in a `<script>`: `state()` is what makes the
component an island, so the handler runs in the browser.

```tscl wrong
<button type="button" (click)="open = !open">Toggle</button>
```

```tscl right
<script>
  let open = state(false)
</script>
<button type="button" (click)="open = !open">{{ open ? 'Hide' : 'Show' }}</button>
```

`[(value)]` binds form fields only (`<input>`, `<select>`, `<textarea>`; `[(checked)]` on a checkbox).

```tscl wrong
<script>
  let text = state('')
</script>
<div [(value)]="text"></div>
```

```tscl right
<script>
  let text = state('')
</script>
<label>Note <input [(value)]="text" /></label>
```

These compile, but are wrong:

- **Changing state through another name.** `items.push(x)`, `form.name = 'a'` on a state, and `t.done = true` on a
  `@for` row in a handler update the page (the compiler writes a copy), but a change through another name doesn't:
  `const t = todos[0]; t.done = true`, or a `find()` or `forEach()` callback. Write it through the state:
  `todos[i].done = true`. In development such a change throws a `TypeError`.
- **Focusing what a handler just showed.** An event's writes reach the page after its handlers return, so in
  `open = false; trigger.focus()` the trigger is still `inert` (or `hidden`, or not inserted by an `@if` yet) and the
  call does nothing. Await `tick()` from `clarusjs/runtime` first: `open = false; await tick(); trigger.focus()`. The
  same goes for `scrollIntoView()`, `showModal()` and `select()`.
- **`@for` without `track`.** Rows are matched by position, so a row's state moves to another item when the list
  changes order. `clarusjs check` warns; use `track item.id` (or another unique key).
- **Other frameworks' habits.** There is no `useState`, `ref()`, `this` or `className`: use `state()`, plain
  variables and `class`. `clarusjs check` reports names that don't exist.
- **Images, labels and buttons without names.** `clarusjs check` lints them: give every `<img>` an `alt` (`alt=""`
  for decoration), every `<label>` a field, every button and link text or `aria-label`.
