---
title: "Type checking"
group: "Tooling"
order: 1
description: "Type-check templates with clarusjs check: inputs, holes, events and imported data, reported at file.tscl:line:col."
---

# Type checking

<p class="td-lead"><code>clarusjs check</code> type-checks your templates with your project's own TypeScript, and reports errors where you wrote them: <code>file.tscl:line:col</code>.</p>

## Set up

Install TypeScript in your project (clarusjs uses whichever version you have), then add a script:

<pm [commands]="['add -D typescript']" />

```ts
// package.json
"scripts": { "check": "clarusjs check" }
```

Then run it:

<pm [commands]="['run check']" />

If your project has a `tsconfig.json` (or, in JavaScript, a `jsconfig.json`), its settings are used; otherwise strict defaults with browser types. [Getting started](./getting-started.md#typescript-or-javascript) shows both, with the generated `.clarusjs/views.d.ts` and `.clarusjs/routes.d.ts` included for your editor.

## What it checks

- **Inputs.** Using a component checks the values you pass against its `@input` types: a missing input, an unknown one, or a wrong type is an error on the tag.
- **Holes and attributes.** Every `{{ }}` and `[attr]` expression is type-checked against the inputs, script variables and imports it can see. A `{{ }}` hole may show any value (an object [shows as JSON](/guide/holes)), but not a signal itself: a store imported from a `.ts` module, written `{{ todos }}`, is an error saying to read it, `{{ todos.get() }}`, or, for a writable store, to bind it in the script, `let items = shared(todos)`. A `derived()` value is read with `.get()`.
- **Control flow.** `@if` narrows types like `if`, and `@for` types the row variable from the list. A type guard narrows an input on both sides, `@if (isGroup(entry)) { … } @else { {{ entry.href }} }`, as does a method guard, `nav.isGroup(entry)`.
- **Events.** In `(click)="…"`, `$event` has the right event type, such as `MouseEvent`.
- **Attributes.** `[disabled]="…"` on a boolean attribute takes a boolean: a string, even `'false'`, would switch it on. Any other `[attr]` takes text, a number or a boolean; an object would show as `[object Object]`.
- **Rendering by name.** `render('components/pill', { text })` from `clarusjs/views` is checked against the view's inputs, through the generated `.clarusjs/views.d.ts`.
- **Scripts and data.** A `<script lang="ts">` is TypeScript, checked as any `.ts` file ([TypeScript in scripts](#typescript-in-scripts)); a `<script>` without `lang` is JavaScript, checked with the types it gets from your inputs, JSDoc, its imports and inference ([below](#scripts-without-lang-are-javascript)). Data brought in with `@import` is typed like any module.
- **Markdown pages.** Pages from the plugin's `sources` (Markdown from `@clarusjs/content`) are checked as the build sees them: a component used in a `.md` page is checked like in a `.tscl` page, with errors at `page.md:line:col`. `clarusjs check` reads the sources, and `resolve.alias`, from your `vite.config`.
- **Options and exports with no effect** (`no-effect`). A `+guard.ts` that exports no `guard` (every request under it would answer 500), or a `.load.ts` that exports `loader` (or another `load…` name) but no `load`, is an error on that file. A `routes` pattern that matches no page or endpoint, or a `headers` pattern that matches no route, `public/` file or built asset, is a warning on the config file, and an endpoint a page answers for (a shared path, or one a page's `[param]` or catch-all takes), on the endpoint {since=0.43.1}. `vite build` reports the same: the errors fail the build. {since=0.41.0}

```tscl
{{-- src/pages/index.tscl --}}
@import { nav } from '../nav'
@for (item of nav) { <a [href]="item.hrfe">{{ item.title }}</a> }
```

```sh
$ pnpm check
src/pages/index.tscl:2:38 error TS2339: Property 'hrfe' does not exist on type '{ title: string; href: string; }'.

1 error
```

## TypeScript in scripts {since=0.20.0}

Write `<script lang="ts">` and the script is TypeScript: annotations, interfaces and type aliases, generics, `as` and `satisfies`, type-only imports. The build removes the types (it never type-checks); `clarusjs check` and your editor read the script as written, so hovers, completion and errors work as in any `.ts` file.

```tscl
<script lang="ts">
  import type { Item } from './types.ts'
  interface Row { id: number; label: string }
  let rows = state<Row[]>([])
  const first = (list: Item[]): Item | undefined => list[0]
</script>
```

An `interface` or `type` at the top of the script is visible to `@input` too: `@input user: User`.

TypeScript that needs generated code isn't supported, as in Node's type stripping: `enum` (use a union of strings, or an object with `as const`), `namespace`, constructor parameter properties, class modifiers (`private`, `readonly`…) and decorators. Each is an error at its place.

## Types in template expressions {since=0.26.0}

Template expressions and event handlers take TypeScript's assertions, in any component: the non-null `x!`, `x as T`, `x satisfies T`, and a type on a handler's parameter. The build removes them, as it does a `<script lang="ts">`'s types; `clarusjs check` and your editor read them as written, so `x!` narrows and a cast that can't hold is an error at its place.

```tscl
<p>{{ user!.name }}</p>
<input (input)="text = ($event.target as HTMLInputElement).value" />
@for (row of rows as Row[]; track row.id) { <li>{{ row.label }}</li> }
```

Try it: the input's handler reads `($event.target as HTMLInputElement).value`, the name is `user!.name` and the list is `rows as Row[]`; the built JavaScript has none of the types.

<div class="demo"><type-demo /></div>

Two forms are errors, at their place: `<T>x` (next to HTML it reads as a tag: write `x as T`), and a two-way binding to a cast, `[(value)]="form as Form"` (bind the path itself; `[(value)]="form!.name"` writes back to `form.name`). An expression that is valid JavaScript keeps its JavaScript meaning: `a < b > (c)` is two comparisons, not a call with a type argument.

## Scripts without lang are JavaScript {since=0.17.0}

A `<script>` without `lang` runs as JavaScript, so TypeScript-only syntax in it is an error, in the build and in `clarusjs check` alike, at its place:

```sh
src/pages/export.tscl:4:21 TypeScript syntax in a <script> (scripts are JavaScript): a type argument, request<string>(…). For TypeScript, write <script lang="ts">; in JavaScript, types come from JSDoc, @input and the .ts modules a script imports
```

A type argument is the one to watch: JavaScript reads `request<string>('/a')` as two comparisons, `request < string > ('/a')`, so without the error it would fail only when it runs. Annotations (`let n: number`), casts (`as`, `satisfies`, `!`) and type declarations (`interface`, `type`) are reported the same way.

Types come from elsewhere:

- **Inputs:** `@input user: User`, with `User` from `@import type { User } from './types.ts'`.
- **Inference:** `state(0)` holds a number and `state({ name: '' })` an object with a `name`; an empty list (`state([])`) is widened, so it can hold anything you add.
- **`.ts` modules:** put a typed helper in a `.ts` file and import it. Its types reach the script: `export const exportCsv = () => request<string>('/api/export')` in `api.ts`, then `resource(exportCsv)`.
- **JSDoc** {since=0.20.0}: as in any JavaScript file, `@param`, `@returns`, `@type`, `@typedef` (with `@property`) and `@import` type what they annotate, for `clarusjs check` and in your editor (hovers, completion, errors). A parameter without one takes its type from where the function is used when it can (a callback passed to `map`, or a function typed with `@type`); for the script's own functions, and callbacks passed straight to them, it's `any`.

```tscl
<script>
  /** @import { Item } from './types.ts' */
  /** @type {Item[]} */
  let items = state([])
  /**
   * Adds an item.
   * @param {string} label
   * @returns {Item}
   */
  function add(label) {
    const item = { id: items.length, label }
    items = [...items, item]
    return item
  }
</script>
```

## In CI

The command exits with 1 when there are errors, so it fails a CI job on its own. [Lint](/guide/lint) warnings don't, unless you add `--strict`. Add `--json` to get the diagnostics (file, line, column, severity, code, message) for other tools. `--fix` applies lint [fixes](/guide/lint#fixes) to your files first. This site checks itself in CI the same way.

With TypeScript 7.1 beta and `contentMappers` in your tsconfig, `clarusjs check` runs without the mapper (it reads its own generated files), so it needs no `--runExternalCode` and checks the same files as on TypeScript 7.0. An error TypeScript reports without a file, such as a missing `types` entry, is reported at `.clarusjs/tsconfig.check.json` and fails the check.

```yaml
- run: pnpm check
```

## Plain tsc

Plain `tsc` doesn't read `.tscl` files, but it reads the TypeScript module `clarusjs check` writes for each one, in `.clarusjs/virtual` (`src/components/card.tscl.ts` for `card.tscl`). With that folder in your tsconfig's `rootDirs` and `include`, as in [Getting started](./getting-started.md#typescript-or-javascript), a `.ts` file's `import { render } from './card.tscl'` resolves, typed as the component: `tsc` and your editor report a wrong use of it. The generated modules import each other with a `.ts` extension (so `allowImportingTsExtensions`, in a JavaScript project too), and a component imported through `~/` from its mirror under `.clarusjs/virtual/src` (so the second `~/*` path).

```json [tsconfig.json]
{
  "compilerOptions": {
    "allowImportingTsExtensions": true,
    "noEmit": true,
    "rootDirs": [".", ".clarusjs/types", ".clarusjs/virtual"],
    "paths": { "~/*": ["./src/*", "./.clarusjs/virtual/src/*"] }
  },
  "include": ["src", ".clarusjs/virtual"]
}
```

- **Written by `clarusjs check` only.** Dev and build don't write these modules. Run `clarusjs check` once before `tsc`, and again after you change a component's inputs, or `tsc` sees the old ones. Without them, the import fails with `TS2307: Cannot find module './card.tscl'`.
- **Errors inside a component** are `clarusjs check`'s to report, at `card.tscl:line:col`. Plain `tsc` checks the generated module too, and reports one there at the module's path, `.clarusjs/virtual/…`.

For type errors in `.tscl` files as you type, use TypeScript 7.1's [content mapper](./editor.md#type-errors-as-you-type): add `contentMappers` at the top level of `tsconfig.json`, include your `.tscl` folders, and run `tsc --noEmit --runExternalCode`.

## How it works

Each `.tscl` file is turned into a TypeScript file that means the same thing (`@if` becomes `if`, a component tag becomes an object typed as its inputs) and is never run. TypeScript checks those files, and each error is mapped back to the template. They are written to `.clarusjs/`: keep that folder out of version control.

::: info Editor support
For type errors, hover and completion as you type in `.tscl`, see the optional [TypeScript 7.1 content mapper setup](./editor.md#type-errors-as-you-type). `clarusjs check` also works with TypeScript 7.0 and checks Markdown pages.
:::
