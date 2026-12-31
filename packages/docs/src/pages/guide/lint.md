---
title: "Lint"
group: "Tooling"
order: 4
description: "Template rules clarusjs check reports as warnings: unused inputs and imports, images without alt, unnamed buttons. Turn them off, add your own, use ESLint."
---

# Lint

`clarusjs check` also lints templates, with rules only clarusjs understands. Findings are warnings at their place, next to [type errors](/guide/type-checking), and editors show them as you type.

```
src/components/card.tscl:4:3 warning img-alt: <img> without alt: describe the image, or use alt="" when it is decoration

1 warning
```

## Rules

| Rule | Code | Reports |
|---|---|---|
| `unused-input` | [CL0080](/errors/CL0080) | an `@input` or `@model` the template and script never read |
| `unused-import` | [CL0082](/errors/CL0082) | a component never used as a tag, or imported data never read |
| `img-alt` | [CL0083](/errors/CL0083) | an `<img>` without `alt` (use `alt=""` for decoration) |
| `label-field` | [CL0084](/errors/CL0084) | a `<label>` with no field inside it and no `for="…"` |
| `accessible-name` | [CL0085](/errors/CL0085) | a `<button>` or link with no text, `aria-label`, `aria-labelledby` or `title` |
| `one-root` {since=0.16.0} | [CL0049](/errors/CL0049) | a component without [one root element](/guide/components#one-root-element) (pages, layouts and whole documents are exempt; a layout kept outside a `layouts` folder is reported): an error, as it is in the compiler {since=0.38.0} |
| `multi-word-name` {since=0.17.0} | [CL0086](/errors/CL0086) | a component imported under a one-word name (`card`): two words or more (`userCard`, `UserCard`) give it a [kebab-case tag](/guide/components#automatic-imports) (`<user-card>`) and can't be mistaken for an HTML element, today's or a future one |
| `for-shadow` {since=0.17.0} | [CL0087](/errors/CL0087) | an `@for` row named like something the component declares (a script name, an `@input` or `@model`, an import): inside the loop the row hides it, so `[class]="item"` reads the row |
| `for-outer-row` {since=0.26.0} | [CL0088](/errors/CL0088) | in a [nested `@for`](/guide/lists#nested-loops), an inner row that reads neither its item nor `$index` but uses `$first`, `$last`, `$even`, `$odd` or `$count`: those are the inner loop's, and a row about nothing of its own most likely meant the outer row's. Name it in the outer loop's header (`let first = $first`) and use that. An inner row that reads its item (a separator after each tag but the last, a class on its own first row) isn't reported |
| `factory-shadow` {since=0.24.0} | [CL0089](/errors/CL0089) | a script that declares its own `defProps`, `defModel`, `defEvents` or `defContext` (or, while they're accepted, `props`, `model`, `events` or `context`: an import, a function, a variable) and also calls that name as a factory (`let value = defModel<string>()`): the compiler reads such calls by name, so the call is still the factory and the script's own `defModel` is never what it calls. Rename yours (`import { defModel as storeModel }`). `const props = defProps<T>()` is the factory's own variable and is fine. **An error by default.** |
| `deprecated-factory` {since=0.25.0} | [CL0050](/errors/CL0050) | a call by a factory's old name: `props()`, `model()`, `events()` and `context()` are now `defProps()`, `defModel()`, `defEvents()` and `defContext()`. Fixable (`clarusjs check --fix`, or `clarusjs migrate`). The old names are a compile error since 0.38 |
| `event-name` {since=0.25.0} | [CL0091](/errors/CL0091) | `(window:resize)` or `(document:keydown)`: they listen on the element for an event of that name, which never comes. [Listen to the window or the document](/guide/events#the-window-and-the-document) in the script instead; the compiler warns too. And a misspelled DOM event on an HTML element, `(clik)`, `(onclick)` or `(keyDown)`, with the name it likely meant. A name far from every DOM event is taken for a custom one, and custom elements and components are skipped |
| `attribute-name` {since=0.26.0} | [CL0092](/errors/CL0092) | an attribute HTML doesn't have on an HTML element, with the name it likely meant: `tabindx`, or a JSX name, `className`, `htmlFor`, `ariaLabel` (fixable: `class`, `for`, `aria-label`); an `aria-*` name ARIA doesn't have (`aria-lable`), on any element; and `xlink:href`, deprecated, whose updates the browser ignores in an island (fixable: `href`). Another framework's syntax gets ours, on any element {since=0.32.0}: Vue's `@click`, `:title`, `v-if`, `v-for`, `v-show`, `v-model`; Angular's `*ngIf`, `*ngFor`, `[(ngModel)]`; Svelte's `bind:value` (not fixable: the value's meaning differs). Your own data goes in `data-*`. Custom elements, components, SVG and MathML are skipped, and one list covers every element: `<div open>` isn't reported |
| `non-reactive-update` {since=0.26.0} | [CL0093](/errors/CL0093) | a plain top-level `let` in a `<script>` that a function or an event handler (or a two-way binding) changes and the template shows: nothing tells the page it changed, so it keeps the first value. Make it state: `let n = state(0)`. A `let` set only while the script runs, or one the template never shows (a timer's id), isn't reported |
| `state-snapshot` {since=0.26.0} | [CL0096](/errors/CL0096) | a top-level `const` or `let` in a `<script>` whose value is worked out once from a signal and shown by the template: `const doubled = count * 2` takes `count`'s first value and never follows it. Make it derived: `const doubled = derived(() => count * 2)`. A read inside a function (`const show = () => count * 2`), a signal's own initial value (`state(count)`), `form(order)` from `clarusjs/forms` (it takes the signal) and a value the template never shows aren't reported |
| `spread-shadowed` {since=0.38.0} | [CL0097](/errors/CL0097) | a key of a literal object spread, `[...]="{ title: 'Read' }"`, that an attribute written on the same tag takes (`title="Docs"`): written attributes win whatever the order, so the key is dropped. On a component tag, the same for a written prop. Compared in lowercase on elements; `class` and `style` merge, so they aren't reported. A spread of a variable or a call isn't checked |
| `variant-selector` {since=0.41.0} | [CL0081](/errors/CL0081) | a root that binds `[data-x]` to a prop typed as a union of strings, with `[data-x='v']` rules in its `<style scoped>`: a rule's value that isn't in the union (a typo that styles nothing), and a member other than the default with no rule. A prop typed `string` isn't checked |
| `foreign-store` {since=0.38.0} | [CL0098](/errors/CL0098) | an island's template reading another library's store through a name its `<script>` imports: `{{ counter.getState().n }}` (Zustand), `{{ count.value }}` (a Preact or Vue signal), `.get()`, `.getSnapshot()`. Nothing subscribes, so it shows the server's value and never updates: make it a signal with `shared(from(counter, { get: … }))` ([External stores](/guide/external-stores)). Not imports from `clarusjs`, `.value` only from a signals library, and not a component without browser code |
| `browser-global` {since=0.45.0} | [CL0099](/errors/CL0099) | a component's `<script>` reading `window`, `document`, `localStorage`, `EventSource`, `matchMedia` or another browser-only global in code the server render runs (its top level, an `effect()` or `derived()` callback) outside `if (browser)`: the page answers 500 when it renders, though the build is clean. Event handlers and other functions' bodies aren't reported |
| `html-nesting` {since=0.26.0} | [CL0094](/errors/CL0094) | elements nested in a way the browser's HTML parser rewrites, so the page it builds isn't the server's HTML (and in an island, markers end up elsewhere): a block element (`<div>`, `<ul>`, `<table>`, a heading, another `<p>`…) inside `<p>` closes the `<p>`; `<a>` in `<a>` and `<button>` in `<button>` close the outer one; a `<form>` in a `<form>` is ignored; a heading straight in a heading, or an `<li>` in an `<li>` with no list between, closes the outer one; a table part outside a table (`<tr>` in a `<div>`) is dropped; anything else straight in `<table>`, `<tbody>` or `<tr>` is moved out, before the table; and a `<tr>` straight in `<table>` (or a cell straight in `<tbody>`) gets a `<tbody>` (or `<tr>`) the browser adds. The message names both elements, their lines and what the browser does. It looks through `@if`, `@for` and `@await` and stops at components and custom elements, SVG, MathML and `<template>`; what the parser keeps as written (`<button>` in `<a>`, an `<li>` outside a list) isn't reported. A child component's root inside this template's `<p>` isn't seen: lint reads one file at a time |
| `script-css-import` {since=0.26.0} | [CL0095](/errors/CL0095) | `import './card.css'` (or `.scss`, `.sass`, `.less`, `.styl`, `.pcss`) in a `<script>` or `<script server>`: no page links it. Import a `.css` file in the template, `@import './card.css'`, and [every page that uses the component links it](/guide/styles#stylesheets); a template `@import` takes only CSS, so compile a `.scss`, `.less` or other file to `.css` first and import that. A CSS module (`import s from './card.module.css'`) is reported too: its class names reach the script, but no page links its stylesheet; use a `<style scoped>` block. An import that gives a value (`?inline`, `?url`, `?raw`) isn't reported |
| `server-env-in-browser` {since=0.17.0} | [CL0090](/errors/CL0090) | `process.env`, or an `import.meta.env` variable without the `VITE_` prefix, read in a `<script>` or `<script inline>`, which run in the browser: there `process.env` doesn't exist and Vite sends only `VITE_` variables (or those with your `envPrefix`). Comments and strings that mention them don't count. **An error by default.** See [Environment variables](/guide/environment-variables) |

Each rule has a code {since=0.44.4}, which `clarusjs check` and editors show with a link to its explanation (`clarusjs explain CL0083`); the rule's name stays what levels and ignore comments use. A project's own rules have names only.

A component or `<slot>` inside a label, button or link counts as content: lint can't see what it renders, so it gives it the benefit of the doubt. A `@for` without `track` and a two-way binding on an element it doesn't fit are reported by the compiler itself.

## Warnings and errors

Warnings don't change the exit code, so adding clarusjs to a project's CI doesn't fail it. `--strict` fails on warnings too:

```sh
clarusjs check --strict
```

Set each rule's level in the plugin's options: `'warn'` (the default), `'error'`, or `'off'`.

```ts [vite.config.ts]
clarusjs({
  lint: { 'img-alt': 'error', 'unused-input': 'off' },
})
```

## Ignoring one place

A `{{-- clarusjs-ignore --}}` comment skips its own line and the next one: for the rules it names, or for all of them.

```tscl
{{-- clarusjs-ignore img-alt --}}
<img src="/spacer.gif" />
```

## Fixes {since=0.16.0}

Some findings come with a fix. `clarusjs check --fix` writes them to your `.tscl` files, then checks as usual; ESLint's `--fix` applies the same ones, and editors offer each as a quick fix.

```sh
npx clarusjs check --fix
```

| Rule | Fix |
|---|---|
| `attribute-name` | renames a JSX name to HTML's (`className` → `class`, `ariaLabel` → `aria-label`) and `xlink:href` to `href` |
| `state-snapshot` | wraps the value in `derived(() => …)` |
| `one-root` | wraps the component's top level in a `<div>` (a root `<fragment>` becomes one); a `<script>`, `<style>` or declaration (`@input`, `@import`…) between the roots moves above them first, in order. A `<div>` can change the layout: pick the element that fits |

A fix doesn't re-indent (that would change the text of a `<pre>` inside); run the [formatter](/guide/formatting) afterwards. From code, `applyFixes(source, lint(source, file))` from `clarusjs/compiler` returns the fixed source.

## Writing a rule

A rule is an object with a `name` and a `check` function. `check` gets the file's syntax tree and calls `report(offset, message)` for each finding. Levels, `--strict` and ignore comments work for it as they do for the built-in rules. This site has one: it keeps styles in each component's `<style>` block, where they are scoped and minified.

```ts [src/lint/no-inline-style.ts]
import type { LintRuleDef } from 'clarusjs/compiler'

export const noInlineStyle: LintRuleDef = {
  name: 'no-inline-style',
  check({ elements, report }) {
    for (const el of elements) {
      const style = el.attrs.find((a) => a.name === 'style' && (a.kind === 'static' || a.kind === 'interp'))
      if (style) report(style.start, `style="…" on <${el.tag}>: put it in the component's <style> block`)
    }
  },
}
```

```ts [vite.config.ts]
import { noInlineStyle } from './src/lint/no-inline-style.ts'

clarusjs({ lintRules: [noInlineStyle] })
```

What `check` gets:

| Field | What |
|---|---|
| `elements` | every element, in `@if` branches, `@for` rows and slot fills too, in source order; each has `tag`, `attrs` (with `name`, `kind` and `start`), `children` and `start` |
| `parsed` | the whole file as [`parse`](/reference/compiler#parse) returns it: inputs, imports, script, styles, template |
| `components` | the names of the components the file imports, which are also their tags |
| `reads(name)` | whether the template, the script or an input's type or default reads `name` |
| `report(start, message, fix?)` | a finding at `start`, an offset in the file: an element's, an attribute's or an `@input`'s `start`. `fix`, `{ start, end, text }`, replaces that part of the file with `text` under `--fix` |
| `file`, `source` | the file's path and text |
| `envPrefix` | the prefixes of the environment variables Vite sends to the browser: the project's `envPrefix`, `['VITE_']` by default |

Test a rule with `lint(source, file, levels, rules)` from `clarusjs/compiler`, which returns the findings with their line and column. A rule that throws is reported as an error at the top of the file, so a bug in it doesn't stop the other rules.

## With ESLint

`@clarusjs/eslint-plugin` runs ESLint on `.tscl` files: your rules on each `<script>`, and the template rules above as `clarusjs/template`. Errors land on the line and column you wrote, and `--fix` edits the `.tscl` file.

<pm [commands]="['add -D eslint @clarusjs/eslint-plugin']" />

```js [eslint.config.js]
import clarusjs from '@clarusjs/eslint-plugin'

export default [
  ...clarusjs.configs.recommended,
  {
    files: ['**/*.tscl'],
    rules: { 'prefer-const': 'error', 'no-unused-vars': 'error' },
    // Optional: template rule levels, and your own rules.
    settings: { clarusjs: { lintRules: [noInlineStyle] } }, // see Writing a rule
  },
]
```

The plugin knows how clarusjs scripts work:

- **Names a script doesn't import**: the file's `@input`s, the data it `@import`s, and `state`, `derived` and `shared` are defined, so `no-undef` doesn't report them. Browser globals such as `window` are yours to add, as in any ESLint config (`languageOptions.globals`).
- **Names the template uses**: a function called only from `(click)`, or a value shown only in `{{ }}`, counts as used for `no-unused-vars`.
- **Signals the template writes**: `let open = state(false)` is written by the template (`(click)="open = !open"`, or a binding such as `[(value)]="form.name"`), so `prefer-const` doesn't ask for `const`. The same goes for `shared(store)`.

`clarusjs/template` takes the levels as its option: `'clarusjs/template': ['error', { 'img-alt': 'off' }]`. The rule's own severity applies to every finding, and each message ends with the clarusjs rule's name. The `{{-- clarusjs-ignore --}}` comment works as it does in `clarusjs check`. This site lints itself this way.

### TypeScript rules

A script's syntax is JavaScript; its types come from your inputs and from inference. To use another parser, such as typescript-eslint's, pass it as `parserOptions.parser`:

```js [eslint.config.js]
import tseslint from 'typescript-eslint'

export default [
  ...clarusjs.configs.recommended,
  { files: ['**/*.tscl'], languageOptions: { parserOptions: { parser: tseslint.parser } } },
]
```

typescript-eslint itself needs TypeScript 6 or older: see the setup below.

### Type-aware rules

Rules that need types, such as `no-floating-promises`, `no-unsafe-*` and `restrict-plus-operands`, work with `typeAware: true`. A script's types come from the component's inputs, the data it imports and its signals, as in `clarusjs check`:

```js [eslint.config.js]
export default [
  ...tseslint.configs.recommendedTypeCheckedOnly.map((c) => ({ ...c, files: ['**/*.tscl'] })),
  // After typescript-eslint's presets, which set their own parser: .tscl files keep this plugin's.
  ...clarusjs.configs.recommended,
  {
    files: ['**/*.tscl'],
    languageOptions: { parserOptions: { parser: tseslint.parser, typeAware: true } },
  },
]
```

typescript-eslint doesn't run on TypeScript 7 yet. Type-aware linting needs TypeScript 6 installed as `typescript`, with TypeScript 7 kept for `tsc` under another name:

<pm [commands]="['add -D typescript@npm:@typescript/typescript6 @typescript/native@npm:typescript@^7']" />

Without TypeScript 6, every `.tscl` file reports an error that says so; the other rules don't need it, so leave `typeAware` off until you install it. The compiler options come from the project's `tsconfig.json` (or `jsconfig.json`). Once typescript-eslint runs on TypeScript 7.1, the plugin will use 7.1's own support for `.tscl` files instead, and TypeScript 6 won't be needed.

## In editors

The [editor extension](/guide/editor) shows the built-in rules' findings as warnings. It doesn't read the Vite config yet, so a project's own rules and levels apply in `clarusjs check` (and in ESLint, with the plugin) only. ESLint's own editor extension shows the plugin's findings, with your levels and rules.
