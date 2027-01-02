---
title: "Components"
group: "Templates"
order: 1
description: "A clarusjs component is a .tscl file: a template, optional typed inputs and an optional script."
---

# Components

<p class="td-lead">A component is a <code>.tscl</code> file: a template, optional typed inputs, and an optional <code>&lt;script&gt;</code>. Without a script it is HTML only.</p>

```tscl
{{-- components/user-greeting.tscl --}}
<script lang="ts">
  const { name } = defProps<{ name: string }>()
</script>

<p>Hello, {{ name }}!</p>
```

## Using components

Import a component by name, then use it as a tag. Pass inputs with `[name]="expression"`.

```tscl
@import userGreeting from '../components/user-greeting.tscl'

<user-greeting [name]="'world'" />
```

Or name the file in kebab-case and use it [without importing it](#automatic-imports). One tag is built in and needs no import: `<icon name="lucide:search" />` renders an inline SVG when the site builds, from any Iconify set you install, with no JavaScript. See [Icons](/guide/icons).

## Automatic imports

Components in `src/components/` and `src/layouts/` can be used by name, without `@import`. The name comes from the file's path, so name files in kebab-case:

| File | Tags |
|---|---|
| `src/components/user-card.tscl` | `<user-card>` |
| `src/components/forms/text-field.tscl` | `<forms-text-field>`, and `<text-field>` |
| `src/layouts/site-shell.tscl` | `<site-shell>` |

```tscl
<user-card [user]="user" />
<text-field [label]="'Email'" />
```

- **The full name** is the folders and the file joined with hyphens: always there. **The short name** is the file alone, when no other component has it. When two do (`forms/date-field` and `admin/date-field`), `<date-field>` is an error naming both: write the full name.
- **Only names with a hyphen**, as for custom elements, so a component never takes an HTML element's name. `src/components/card.tscl` is `<card>` to nobody: import it, or move it into a folder.
- **Only what a template uses is imported**, exactly as if you had written the `@import`: nothing else is shipped.
- **An explicit `@import` still works**, with any name, and wins for its own name. Since 0.17.0 a camelCase or PascalCase import name also works in kebab case: `@import userCard` or `@import UserCard` is `<user-card>`, the form these docs use (`<userCard>` works too). One-word names (`Button`) have no kebab form, so they never take an HTML element's place.
- **A web component** (`<my-widget>` registered in the browser) is left alone when no file has its name. When one does, the component wins.
- A file whose name isn't kebab-case (`TextArea.tscl`) isn't named: the build warns about it.

`clarusjs check` and the editor know the same names: they check the inputs, complete the tags and go to the file. To change the folders, or turn this off:

```ts
clarusjs({ components: { dirs: ['src/components', 'src/layouts', 'src/ui'], auto: true } })
```

This site's [Slots demo](/guide/slots#slots-that-pass-data) uses `<item-list>` this way; most of its pages still import components by name, which works the same.

## Attributes on a component

Attributes you write on a component's tag land on its root element: an `id` to link to it, `aria-*` to label it, `data-*` for tests or styling hooks.

```tscl
{{-- components/item-list.tscl: its root is a <ul> --}}
<script lang="ts">
  const { items } = defProps<{ items: string[] }>()
</script>
<ul>@for (item of items; track item) { <li>{{ item }}</li> }</ul>

{{-- a page --}}
<item-list [items]="steps" id="steps" aria-label="Steps" data-test="steps" />
{{-- <ul id="steps" aria-label="Steps" data-test="steps">… --}}
```

- **Which names:** `id`, `role`, `tabindex`, `hidden`, `lang`, `dir`, `style`, and any `data-*` or `aria-*`, written as is or bound (`[aria-controls]="panelId"`). Other names are inputs, and `clarusjs check` reports one the component doesn't declare. `class` is passed too, and [merges](/guide/styles) with the component's own.
- **The passed attribute wins** over the one the component's root writes itself {since=0.38.0}: `<card role="note">` on a root written `role="region"` renders `role="note"`, and a passed `null` removes it. Before 0.38 the root's own won. Except `style`, which is added after a written `style` (a string, an object or an array, as `[style]` takes on an element), and ARIA id lists (`aria-describedby`, `aria-labelledby`, `aria-controls`, `aria-owns`), which are joined: both ids are kept.
- **The `data-cl-` attributes you write**, the forms engine's `data-cl-step`, `data-cl-field` and `data-cl-message` and fragment navigation's `data-cl-swap`, land on the root when written on the tag (`<address-step id="address" data-cl-step />`), as is or bound. From a spread (`[...]`) they're dropped, and the ones the framework sets or wires never pass, wherever they come from: data passed in can't mark a step or fake the runtime's wiring. (`data-cl-persist` passes like any `data-*`.)
- **A declared input is never an attribute:** a component that declares `id` in `defProps()` gets `id` as its input.
- **One root:** they land on the component's [one root element](#one-root-element) (or a component there, which passes them on); with an `@if` chain at the top, on the branch that renders, in an island too {since=0.41.0}.
- **Mostly server HTML:** they ship no JavaScript, except in an island whose root binds one of them itself: it carries the passed value to the browser, so its binding doesn't overwrite it {since=0.38.0}. So does an island whose root is an `@if` chain or a component, for the roots it renders in the browser {since=0.41.0}. A root with its own `[...]` spread takes them after its own keys, so the passed ones win there too (all but `style`, which such a root doesn't take) {since=0.38.0}. A passed `style` reaches a root that binds single properties (`[style.color]`): the island sets only those in the browser, so the passed ones stay, and a property the root binds is the root's even when its value is `null`. A root that binds a whole `[style]` takes no passed `style`.

<tone-demo />

```tscl
{{-- tone-label.tscl: an island --}}
<p class="tone-label" [style.color]="tone">…</p>

{{-- a page --}}
<tone-label [style]="{ fontStyle: 'italic', paddingLeft: '8px' }">Passed style</tone-label>
```

### One root element {since=0.25.0}

A component renders one root element, with everything else inside it. What a parent passes (`class`, attributes, events) lands there, and in its [`<style scoped>`](/guide/styles), `:scope` is that element (when the root is another component, its own scoped styles apply there instead: see [Styles](/guide/styles)).

The root is one element (a component there counts), or an `@if` chain whose branches each hold one element. These don't count: whitespace, comments, `<script>`, `<style>`, `<cl-head>`, and what renders no box: head tags (`<meta>`, `<title>`, `<link>`), `<input type="hidden">` and an element written with `hidden`. Pages, layouts and whole `<html>` documents are exempt.

Several elements at the top, a root `<fragment>`, an `@for` or `@await` at the top, a lone `<slot />` or text are a compile error {since=0.38.0}, which `clarusjs check` and editors report as the `one-root` rule. [`clarusjs migrate`](/reference/cli#clarusjs-migrate) wraps them in a `<div>`; pick the element that fits.

```tscl
{{-- components/term.tscl: a term and its definition, for a <dl> (a <div> may group them) --}}
<script lang="ts">
  const { word } = defProps<{ word: string }>()
</script>
<div class="term">
  <dt>{{ word }}</dt>
  <dd><slot /></dd>
</div>
```

### Several elements without a wrapper: `<fragment>` {since=0.16.0}

`<fragment>` groups elements without rendering one: only its children reach the page. Use it inside the component: in an `@if` branch, a `@for` row, or a slot's content. It isn't a component's root: that's [one element](#one-root-element).

```tscl
@for (item of items; track item.id) {
  <fragment>
    <dt>{{ item.word }}</dt>
    <dd>{{ item.meaning }}</dd>
  </fragment>
}
```

A fragment takes no attributes.

### A component that stands for an element: `@extends` {since=0.16.0}

`@extends input` makes a component take every attribute an `<input>` takes (`name`, `placeholder`, `required`, `disabled`, `autocomplete`…), typed by `clarusjs check`, and puts them on its root. You declare only what the component adds.

```tscl
{{-- components/text-field.tscl --}}
@extends input
<script lang="ts">
  const { type = 'text' } = defProps<{ type?: string }>()
</script>
<input [type]="type" class="field" />

{{-- a page --}}
<text-field name="email" type="email" required placeholder="you@example.com" />
```

- **The root is that element:** one `<input>` here (or, in a stateless component, with no `<script>` and no `@model`, an `@if` … `@else` of one each). Anything else is a build error.
- **Elements:** `button`, `input`, `textarea`, `select`, `option`, `a`, `img`, `form`, `label`, `details`, `dialog`, plus the attributes every element takes (`title`, `autofocus`, `popover`…).
- **The rules above still hold:** the passed attribute wins over the root's own (`type` here, since 0.38; not on a root with a two-way binding such as `[(value)]`, which is compiled for its own `type`), and a declared input is never an attribute.

### Placing passed attributes: `defAttrs()` {since=0.41.0}

By default the attributes a parent writes on a component's tag land on its root. That's wrong for a component whose root is a wrapper: a field in a `<div>` with its label wants `type`, `placeholder` and `required` on the `<input>`, not the `<div>`. `defAttrs()` takes them, and the template places them with `[...]` where they belong. The root no longer takes them; a passed `class` still merges with the root's.

```tscl
{{-- components/labeled-input.tscl --}}
<script lang="ts">
  const { label = '', hint = '' } = defProps<{ label?: string; hint?: string }>()
  const attrs = defAttrs<'input'>()
</script>
<div class="labeled-input">
  <label for="li-field">{{ label }}</label>
  <input id="li-field" [...]="attrs" aria-describedby="li-hint" />
  <small id="li-hint">{{ hint }}</small>
</div>

{{-- a page --}}
<labeled-input label="Email" hint="We never share it." type="email" autocomplete="email" required />
{{-- <div class="labeled-input">…<input id="li-field" type="email" autocomplete="email" required aria-describedby="li-hint">… --}}
```

<div class="demo" id="def-attrs-demo"><labeled-input label="Email" hint="We never share it." type="email" autocomplete="email" placeholder="you@example.com" required /></div>

#### Props or attributes?

`defProps()` declares the values the component reads; `defAttrs()` collects everything else the parent writes on its tag. Every name on the tag goes to exactly one of them.

| What | `defProps()` | `defAttrs()` |
|---|---|---|
| Holds | the values the component reads and renders with | the attributes it only forwards to an element |
| Names | the ones it declares | every other name on the tag |
| Values | anything: strings, numbers, objects, arrays, functions | attribute values: strings, numbers, booleans, `null`; `style` also takes an object |
| Typed by | `defProps<T>()` | `defAttrs<T>()`: a tag, an element type or your own type |
| Placed | wherever the template reads it | where the template spreads it, `[...]="attrs"` |

The rule of thumb: **if the component reads it, it's a prop; if it only passes it on, it's an attribute.** A component that shows `label` declares it; one that just hands `placeholder` to its `<input>` doesn't need to.

The split is by name, never by type, so it works the same in a plain JavaScript `<script>`: the names `defProps()` destructures are the props.

```tscl
<script>
  const { label = '' } = defProps()
  const attrs = defAttrs()
</script>
<div><label>{{ label }}</label><input [...]="attrs" /></div>
```

A spread on the tag splits the same way, key by key, so ten values can come from one object:

```tscl
<labeled-input [...]="field" />
{{-- field = { label: 'Email', type: 'email', required: true }: label is the prop, type and required are attributes --}}
```

#### Which names and values pass {since=1.0.0}

- **Every name that isn't a prop**, whatever the type argument. Before 1.0 only the names that tag took passed, and `defAttrs()` alone took only the usual names: `id`, `role`, `tabindex`, `hidden`, `lang`, `dir`, `style`, `data-*` and `aria-*`.
- **Attribute values only.** An object or a function (`[onPick]="fn"`, `[item]="row"`) is never written as an attribute: declare it as a prop. Values are written as on any element: `null` and `undefined` leave the attribute out; `false` does too and `true` writes it empty, except on `contenteditable`, `draggable`, `spellcheck`, `aria-expanded`, `aria-pressed`, `aria-checked` and `aria-selected` (`"true"` or `"false"`), `translate` (`yes` or `no`) and other `aria-*` (`true` writes `"true"`).
- **Every name only from a parent's tag.** A component loader's data never becomes an attribute, and neither does what a layout gets from the page it wraps. Neither do a page's own props {since=0.43.1}: a route param or a `load()` field named `id`, `hidden` or `data-x` stays data, on the page's root as on its layouts'. Write the attribute in the template (`<article [id]="slug">`) to put one there.
- **Never the framework's markers** (`data-cl-*`), except `data-cl-persist`.

#### Typing them

The type argument is for `clarusjs check` alone (it's compiled away), so it may be anything TypeScript can read:

```ts
const attrs = defAttrs<'input'>()                               // any element's tag: 'input', 'dialog', 'marquee'
const attrs = defAttrs<HTMLInputElement>()                      // an element type
const attrs = defAttrs<HTMLInputElement & { subs: number }>()   // an element plus attributes of your own
const attrs = defAttrs<Field>()                                 // an alias, written in the file or imported
const attrs = defAttrs()                                        // untyped: any name passes
```

`check` uses it on both sides. On the parent's tag, the element's attributes are typed as on that element, your own members as declared (a required one is required on the tag), and a name neither takes is reported. Inside the component, `attrs` has that type:

```tscl
{{-- components/types.ts: export type Field = HTMLInputElement & { subs: number } --}}
<script lang="ts">
  import type { Field } from './types.ts'
  const attrs = defAttrs<Field>()
  const count = attrs.subs.toFixed(0)   // attrs.subs is a number
</script>
<label>{{ count }} <input [...]="attrs" /></label>

{{-- a page --}}
<my-field [subs]="3" placeholder="Search" />   {{-- ok --}}
<my-field [subs]="'3'" />                        {{-- Type 'string' is not assignable to type 'number'. --}}
<my-field placeholder="Search" />                {{-- Property 'subs' is missing --}}
```

A member whose type is an object or a function can't be an attribute, so `check` types it `never`: move it to `defProps()`.

- **Your members win** over the usual names' types: `defAttrs<{ id: number }>()` takes `[id]="3"`.
- **A member a DOM element also has is optional.** TypeScript matches types by shape, so `HTMLDivElement & { value: string }` is also an `HTMLDataElement`, whose `value` it is: `value` is then taken, but not required, and `attrs.value` may be `undefined`. A member of a name no element has keeps whether it's required.
- **`style` may be an object** (`{ style?: { color: string } }`), as `[style]` takes one.
- **A tag through an alias** (`type Tag = 'input'`, then `defAttrs<Tag>()`) is that element's.
- **Without a type,** `defAttrs()` takes any name on the parent's tag, and `attrs` is a `Readonly<Record<string, any>>`.

#### Where you spread them

- The element's own attributes win, as with any `[...]`: the `id` written on the `<input>` above stays.
- The same `attrs` may be spread on more than one element, or not at all; the component decides.
- **In an island,** the attributes reach the elements it renders in the browser too (an `@if` branch, a `@for` row), and follow a parent that re-renders it with new ones, in the template and in the script: a `derived()` reading `attrs` updates.

#### Without a script: `@attrs` {since=1.0.0}

`@attrs` is `defAttrs()` for a component without a script, with the same tag or type after it (or nothing); the template places them with `$attrs`:

```tscl
{{-- components/plain-field.tscl --}}
@input label: string = ''
@attrs input
<div class="labeled-input">
  <label for="pf-field">{{ label }}</label>
  <input id="pf-field" [...]="$attrs" />
</div>

{{-- a page --}}
<plain-field label="Code" inputmode="numeric" maxlength="6" data-kind="otp" />
```

<div class="demo" id="at-attrs-demo"><plain-field label="Code" inputmode="numeric" maxlength="6" data-kind="otp" /></div>

`@attrs HTMLInputElement & { subs: number }` and `@attrs Field` (with `@import type { Field } from './types.ts'`) work as the script form does. The component stays stateless: it ships no JavaScript.

#### Rules

- **One per component:** one `defAttrs()` or one `@attrs`, not both.
- **Not with `@extends`**, which puts the passed attributes on the root instead.
- `defAttrs()` is assigned to a `const`, and takes no arguments.

#### Upgrading from 0.41

A component with `defAttrs()` now receives every name its parent writes that isn't a prop. If one relied on a name not passing (a parent writing `tone="accent"` the component ignored), that name now lands where the component spreads `attrs`: declare it with `defProps()` to keep it off the element.

## Importing data

Import values a template needs with `@import { … } from '…'`, or `@import data from './data.json'`. In a server-rendered component without a script the import only runs on the server, so it can even read files at build time. In an interactive component, or a page on a client route (rendered in the browser), it is sent to the browser with the component's code: there, read files in `load()` and return only public data.

```tscl
@import { posts } from '../data/posts.ts'

<ul>
  @for (post of posts; track post.slug) { <li>{{ post.title }}</li> }
</ul>
```

::: tip
Mistakes are build errors with a location, for example `components.tscl:3:9 unclosed <span>`.
:::

## Loading data

A component can load its own data. Put a `load()` in a `.load.ts` file next to it, and what it returns fills the component's inputs, so the page using it passes nothing:

```ts
// src/components/latest-release.load.ts
export async function load({ locals }) {
  const latest = await releases.newest()
  return { version: latest.version, changes: latest.changes.length }
}
```

```tscl
{{-- src/components/latest-release.tscl --}}
<script lang="ts">
  const { version = '', changes = 0 } = defProps<{ version?: string; changes?: number }>()
</script>

<p>Latest: clarusjs {{ version }}, with {{ changes }} changes.</p>
```

The Release notes page shows this one, as `<latest-release />`.

- **In parallel:** before a page renders, every component loader it uses runs at once, however deeply the components are nested, then the page renders with their results. A slow loader doesn't wait for another. Layout loaders (`+layout.load.ts`) run with them.
- **The route's context:** a loader gets the same `{ params, request, url, cookies, locals }` as a page's `load()` (see [LoadContext](/reference/server#loadcontext)), but not its parent's props, so loaders can't depend on each other.
- **When it runs:** like the page: once at build for a static page (no cookies there), on every request for a server route.
- **The parent's props win:** what a page passes to the component overrides what its loader returned.
- **Inputs only, never an answer:** a component's or a layout's loader can't return a `Response` (`error(404)`, `redirect()`): only a page's own `load()` answers a request. To turn a visitor away from every page in a folder, use a [`+guard.ts`](/guide/auth#guarding-a-folder) there, and pass what the layout needs through `locals`. `clarusjs check` reports a loader that may return one, in its `.load.ts` {since=0.46.0}.
- **Islands:** a component with a `<script>` gets its loaded inputs in the browser too, like any other props.
- **Not in client routes yet:** they render in the browser, where loaders don't run. Using such a component there is an error at build.

### In what order the server waits

A server render waits in three steps, one after the other:

1. **The page's `load()`.** A `Response` it returns (such as `redirect()`) is the answer, and nothing else runs.
2. **Component and layout loaders,** all at once.
3. **The render.** A component's `<script server>` that awaits finishes before its template renders, so a component with one inside another with one waits for it: nested awaits add up, one after another. Components side by side start together. An `@await` outside an island is awaited here too.

The response is sent once the render is done: a slow `<script server>` or `@await` outside an island holds back the whole page, not only its part. To show the page first and the slow part when it comes, fetch that part in an island ([`@await` in an island](/guide/fetching#in-an-island-await), or a [resource](/guide/fetching#a-resource)).

## Composing in code: `h()`

Most pages compose components in their template. When which component renders isn't known until the server runs (a dashboard whose widgets come from settings, a layout generated from data, a wrapper that passes everything through), build it in code with `h()` from `clarusjs/views`, like Vue's `h()`. It takes a component's name (its path, `'components/chart'`) or an element's tag, then props, then children, and returns HTML that a template inserts as is:

```ts
// src/pages/dashboard.load.ts
import { h } from 'clarusjs/views'

export async function load() {
  const widgets = await getWidgets() // [{ view: 'components/chart', props: { … } }, …]
  return { grid: await h('div', { class: 'grid' }, widgets.map((w) => h(w.view, w.props))) }
}
```

```tscl
{{-- src/pages/dashboard.tscl --}}
<script lang="ts">
  const { grid } = defProps<{ grid: any }>()
</script>
<main>{{ grid }}</main>
```

- **Props are typed** by the component, as in a template, and text children are escaped. An object fills named slots: `h('components/card', { title: 'Hi' }, { default: [h('p', {}, ['Body'])], footer: 'Read more' })`.
- **Server only:** it runs in `load()` and other server code, not in an island's script, and its result can't be sent to the browser as an island's props.
- **Pick names from your own list,** never from request data: a name decides what renders.
- **Some things stay in templates,** where the compiler checks them: `on*` attributes, `srcdoc`, and tags like `script` or `iframe` are refused.

Its parameters and every rule are in the [server reference](/reference/server#h).

## Components from packages

Import a component from a package by its path, as you would any module. It can be interactive, have scoped styles, and import other components:

```tscl
@import docsLayout from '@acme/docs-theme/layout.tscl'

<docs-layout [title]="'Home'"><h1>Hello</h1></docs-layout>
```

clarusjs follows `@import` lines from `src/` into packages, so a package's islands get their own chunk and its styles join yours, in development and in builds. A package shares components by shipping its `.tscl` files (export them in `package.json`, for example `"exports": { "./*": "./src/*" }`).

## Components from libraries {since=0.16.0}

List a component library in your config, and its components work by name, like your own [automatic imports](#automatic-imports):

```ts
// vite.config.ts
clarusjs({ components: { libraries: ['@clarusjs/ui-primitives'] } })
```

```tscl
<ui-tabs label="Package manager" [(value)]="pm">
  <ui-tab-list><ui-tab value="npm">npm</ui-tab></ui-tab-list>
  <ui-tab-panel value="npm"><code>npm install clarusjs</code></ui-tab-panel>
</ui-tabs>
```

- **Names:** the library's prefix and the file's path, joined with hyphens (`ui` and `tab-list.tscl` make `<ui-tab-list>`, `ui` and `menu/item.tscl` make `<ui-menu-item>`). Give it your own prefix with `{ from: '@clarusjs/ui-primitives', prefix: 'p' }` (`<p-tabs>`).
- **Who wins:** an `@import` in the file, then your own components, then libraries. A name two libraries share is a build error that names both: `@import` the one you mean.
- **Only listed ones:** installing a package that ships components doesn't add tags to your templates until you list it.
- **Checked and in your editor:** `clarusjs check` types their inputs as for your own. The dev server and `check` write the names, and your `components.dirs`, to `.clarusjs/components.json`, where the editor finds them (it doesn't run your Vite config); run either once after adding a library or changing the folders.

### Making a library

Say where the components are and their prefix in the library's `package.json`, and export the files so `<package>/<file>` imports them:

```json
{
  "name": "@acme/ui",
  "clarusjs": { "components": "./src", "prefix": "acme" },
  "exports": { "./*": "./src/*" }
}
```

Every `.tscl` file under `src/` is then a component: `src/dialog.tscl` is `<acme-dialog>`, imported as `@acme/ui/dialog.tscl`.

The prefix is kebab-case (lowercase letters, digits, hyphens). It may be empty, but then only files whose names have a hyphen are components, since a tag without one could be an HTML element. If `exports` doesn't map a component's path to its file, the build says so. Map it with a plain path or a `"default"` condition: the build follows it as Node resolves it, so an `"import"`-only target isn't found.
