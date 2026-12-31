---
title: "clarusjs/compiler"
group: "APIs"
order: 7
description: "compile(), parse() and ClarusError: the compiler's API for tools, with its types, caveats and usage."
---

# clarusjs/compiler

<p class="td-lead">The compiler, for tools: an editor, a linter, a docs generator, a different bundler. Apps don't need it; the Vite plugin calls it.</p>

```ts
import { compile, parse, ClarusError } from 'clarusjs/compiler'
```

## compile()

```ts
compile(source: string, options: CompileOptions): CompileResult
```

Compiles a `.tscl` component. For the server target, the result is a module whose `render(props)` returns the component's HTML. For the client target, it's an island's `attach(root, props)`, or `export {}` when the component has no script.

### Parameters

- **`source`**: the `.tscl` text.
- **`options`**:
  - **`file`**: the file's path, used in error messages and to derive the style scope.
  - **`target`**: `'server'` or `'client'`.
  - **`clientUrl`**: for the server target of an island, the URL its client module is served at.
  - **`renderImports`**: import child components' render functions with `?render`, for a render module that runs in the browser.
  - **`scope`**: the id that scopes the component's `<style scoped>` (default: derived from `file`).
  - **`collapseWhitespace`**: each run of whitespace in template text becomes one character (a newline if it had one), except in `<pre>`, `<textarea>`, `<script>` and `<style>`. The Vite plugin turns it on for `vite build`.
  - **`base`**: the site's base path (`'/docs/'`). Root-relative URLs in attributes (`href`, `src`, `srcset`, `action`…) get it: static ones when compiled, dynamic ones when rendered. `'/'` or none changes nothing. The Vite plugin passes Vite's `base`. See [Deploying under a path](/guide/deploy-under-a-path).
  - **`components`**: tag name → component path, for [automatic imports](/guide/components#automatic-imports): a tag the template uses that's listed here and not imported by the file is imported. Build it with `componentIndex(files, dirs).names` (both exported here): `files` are root-relative `.tscl` paths, `dirs` the folders to name them from (`COMPONENT_DIRS` by default). Without it, only `@import`ed components are components.
  - **`layouts`**: the page's [layouts](/guide/layouts), outermost first, as import specifiers (`'/src/pages/+layout.tscl'`). The template is wrapped in them, each getting the route's `path` and `params`; a page with `@layout none` isn't. The Vite plugin passes its folder and config layouts.
  - **`icon`**: `(name) => IconLookup`, finds the icons of [`<icon name="set:name" />`](/guide/icons). Pass `(name) => resolveIcon(name, file)` from `clarusjs/icons`; without it, `<icon>` is an error. The Vite plugin, `clarusjs check` and the editor pass it.
  - **`iconModule`** {since=0.45.0}: `(specifier) => string | undefined`, the text of the module an `<icon [map]>` [imports its map from](/guide/icons#picking-from-a-map). Pass `(specifier) => iconModule(specifier, file, aliases)` from `clarusjs/icons`; without it, an imported map is an error. The compiler reads the map's object literal from the text and never runs the module.

`CompileOptions` also has `loader` and `hot`, marked `@internal`: only the Vite plugin passes them, and they may change without notice.

### Returns

A `CompileResult`:

- **`code`**: the module.
- **`stateful`**: the component is an island (it has a script, or a `@model`).
- **`css`**: its stylesheet. `<style scoped>` blocks are wrapped in `@scope`; the others are kept as written.
- **`warnings`**: things that compile but likely aren't meant, each a located `ClarusError` (not thrown).
- **`map`** {since=0.43.0}: a version 3 `SourceMap` to the `.tscl`, so a stack trace or DevTools points at the component's own line (the Vite plugin passes it on). The script's lines map to theirs; a `{{ }}` hole, an `(event)`'s handler, a bound attribute, an `@if` or `@else if` condition, an `@for`'s list and `track` key and an `@await`'s promise map to where they're written, each line of one written over several lines to its own. The rest maps to nothing: what the compiler writes, and in an island page its layouts' expressions. Its copy of the source has the `{{-- --}}` comments blanked, as the output never has them, and in a module the browser loads, the `<script server>` block too. Absent when no script line or template expression maps to the `.tscl`.

### Caveats

- **Pure:** strings in, strings out. It reads no files and imports nothing.
- **A template it can't compile** throws a [`ClarusError`](#claruserror) with its place.

### Usage

```ts
const { code, css, stateful, warnings } = compile(source, { file: 'src/components/card.tscl', target: 'server', clientUrl: '/card.js' })
for (const w of warnings) console.warn(w.message)
```

## parse()

Stable, additively {since=0.43.0}: a 1.x minor may add a node `type` or an optional field as the template syntax grows, never change or remove an existing one. A tool that walks the nodes keeps (or skips) a `type` it doesn't know; see [the syntax tree grows additively](/guide/stability#the-syntax-tree-grows-additively). `componentIndex()` and the other helpers below stay experimental.

```ts
parse(source: string, file: string): ParsedFile
```

Parses a `.tscl` file into its syntax tree, without compiling it.

### Returns

A `ParsedFile`:

- **`inputs`**: each `@input` and `@model`, as an `InputDecl` with its name, type text, default and offsets;
- **`imports`**: each component `@import` (`ImportDecl`);
- **`extends`**: `@extends tag`, as `{ tag, start }`, when the file has one;
- **`attrs`**: `defAttrs()` or `@attrs`, as `{ name, start, tag? | type? }` (`name` is `$attrs` for the directive), when the file has one;
- **`events`**: each `@event`, as an `EventDecl` with its name, value type (`'void'` when none) and offsets;
- **the script, styles and template nodes**: `TemplateNode`s, whose elements carry `Attr`s.

Every node has a `start` offset into the source.

### Caveats

- **Expressions stay raw strings:** `parse()` doesn't parse JavaScript. `compile()` checks them.
- **A syntax error** (an unclosed `@if (`, a stray `}`) throws a `ClarusError`.

### Usage

```ts
const { inputs, imports } = parse(source, 'src/components/card.tscl')
console.log(inputs.map((i) => `${i.name}: ${i.type}`))
```

## lint()

```ts
lint(source: string, file: string, levels?: LintConfig, rules?: LintRuleDef[], options?: { envPrefix?: string | string[] }): LintMessage[]
```

Runs the [lint rules](/guide/lint) on one `.tscl` file: the built-in ones and `rules`, at their `levels` (`'warn'` by default, `'error'` or `'off'`). Each finding has its `rule`, a built-in rule's `code` {since=0.44.4} (`CL0083`, explained at [/errors](/errors)), `severity` (`'warning'` or `'error'`), `message`, `file`, `line`, `column` and `start` offset, and a `fix` when it has one. A `{{-- clarusjs-ignore --}}` comment skips its line and the next. `options.envPrefix` is Vite's (`'VITE_'` by default), for the rule on environment variables in browser code; `clarusjs check` passes the project's. Like `parse`, it throws a located `ClarusError` for a syntax error.

```ts
import { lint } from 'clarusjs/compiler'

for (const m of lint(source, 'src/components/card.tscl')) console.log(`${m.line}:${m.column} ${m.rule}: ${m.message}`)
```

`lintRules` is the list of built-in rules, and `LintRuleDef` the type of one. See [Writing a rule](/guide/lint#writing-a-rule).

## libraryNames() {since=0.16.0}

Experimental, like `componentIndex()`, `COMPONENT_DIRS` and `withLibraries()`.

```ts
libraryNames(libraries: { name: string; prefix: string; files: string[] }[]): ComponentNames
```

Tag names for [components from libraries](/guide/components#components-from-libraries): each file's prefix, folders and name joined with hyphens (`ui` + `dialog.tscl` is `ui-dialog`), mapped to `<package>/<file>`. Only names with a hyphen count. A name two libraries share maps to both paths, which `check` reports as ambiguous where it's used.

```ts
libraryNames([{ name: '@clarusjs/ui-primitives', prefix: 'ui', files: ['dialog.tscl'] }])
// { 'ui-dialog': '@clarusjs/ui-primitives/dialog.tscl' }
```

## withLibraries() {since=0.16.0}

```ts
withLibraries(own: ComponentNames, libraries: ComponentNames): ComponentNames
```

The app's own component names with the libraries' added; a name the app's own components have stays theirs. Pass the result as `compile()`'s `components`:

```ts
import { COMPONENT_DIRS, componentIndex, libraryNames, withLibraries } from 'clarusjs/compiler'

const components = withLibraries(componentIndex(files, COMPONENT_DIRS).names, libraryNames(libraries))
```

## applyFixes() {since=0.16.0}

```ts
applyFixes(source: string, messages: readonly LintMessage[]): string
```

The source with the [fixes](/guide/lint#fixes) of `messages` applied (a finding's `fix` is a `LintFix`: `{ start, end, text }`). Findings without one are skipped; of overlapping fixes, the first by position wins, so lint again for the rest.

```ts
import { applyFixes, lint } from 'clarusjs/compiler'

const fixed = applyFixes(source, lint(source, 'src/components/card.tscl'))
```

## ClarusError

```ts
class ClarusError extends Error {
  file: string; line: number; column: number; code?: string
  related?: { file: string; line: number; column: number; label: string }[]
  fix?: { start: number; end: number; text: string }[]
}
```

A compile error pointing at a place in a `.tscl` file. Its message reads `file:line:column text` (1-based), and the place is also in `file`, `line` and `column`. `compile()` and `parse()` throw it, and `compile()`'s warnings are `ClarusError`s too.

`code` {since=0.44.2} names the rule the error breaks, `CL` and four digits (`CL0019`). It's stable across versions where the message's wording isn't, so match on it rather than the text. Each code is explained at [/errors/CL0019](/errors/CL0019) and by `clarusjs explain CL0019`. The template parser's own errors have one, and so do the compiler's checks and warnings, and those from a component's script and its `<style>` {since=0.44.4}. Keep a fallback for a `ClarusError` whose `code` is undefined: an older clarusjs's, or a check of the compiler's own.

`related` {since=0.44.4} lists the other places an error is about, such as where a name was first declared (`label: 'first declared here'`) or where a block that's still open began. `fix` {since=0.44.4} holds edits that certainly fix it, offsets into the source, as a lint finding's `fix`: a repeated import's removal, or a factory's old name renamed. [`applyFixes`](#applyfixes) applies them (`applyFixes(source, err.fix.map((fix) => ({ fix })))`); most errors have neither.

```ts
try {
  compile(source, { file, target: 'server' })
} catch (err) {
  if (err instanceof ClarusError) report(err.file, err.line, err.column, err.message)
  else throw err
}
```

## clarusjs/icons

Node only: it reads the [Iconify](https://icon-sets.iconify.design/) sets a project installs (`@iconify-json/<set>`), from the nearest `package.json` above a file. Sets found are cached; a missing one isn't, so installing it is enough.

```ts
import { resolveIcon, iconSets, iconNames, iconSvg, iconModule } from 'clarusjs/icons'
```

- **`resolveIcon(name, fromFile)`**: `{ data }` for `set:name` (`{ body, width, height, left, top }`), or `{ missing: 'set', set }`, or `{ missing: 'icon', set, suggestions }` with the closest names. Throws for an alias that flips or rotates its icon (not supported yet).
- **`iconSets(fromFile)`**: the installed sets, `{ prefix, name, total }`.
- **`iconNames(set, fromFile)`**: the names in a set, sorted (none when it isn't installed).
- **`iconSvg(data, attrs?)`**: a standalone `<svg>` for an icon.
- **`iconModule(specifier, fromFile, aliases?)`** {since=0.45.0}: the text of the module `specifier` names, resolved from `fromFile` as the app's imports are (relative, through `aliases` such as `~/` and tsconfig `paths`, or a package's export; extensionless, `.js` for a `.ts`, or a folder's index). `undefined` when there's no such module.

`checkIcons(parsed, file, source, icon, iconModule?)` from `clarusjs/compiler` returns every `<icon>` error in a file (compiling stops at the first). Experimental.

## Types

Types these entry points export for your own code to use, beside the ones above. Your editor shows each one's full shape.

| Type | From | What it is |
|---|---|---|
| `IconModuleReader` | `clarusjs/compiler` | Reads the module an `<icon [map]>` imports its map from: `iconModule` from clarusjs/icons, bound to the file being compiled. |
| `IconResolver` | `clarusjs/compiler` | Finds an icon by `set:name` for `<icon>`: `resolveIcon` from clarusjs/icons, bound to the file being compiled. |
| `Library` | `clarusjs/compiler` | A component library an app uses, resolved: its package `name`, the `prefix` of its tags, and its `.tscl` files (posix, relative to the folder its package.json's `clarusjs.components` names). |
| `LintContext` | `clarusjs/compiler` | What a rule's check() gets: the file, its syntax tree, every element in it, and report(). |
| `LintElement` | `clarusjs/compiler` | A template element, as `parse` returns it. |
| `LintLevel` | `clarusjs/compiler` | A rule's level: 'warn' (the default), 'error', or 'off'. |
| `LintRule` | `clarusjs/compiler` | The built-in rules' names. |
| `IconData` | `clarusjs/icons` | An icon as the compiler draws it: its SVG body and its box (`viewBox="left top width height"`). |
| `ComponentNames` | `clarusjs/compiler` | A tag name's component: its root path (`/src/components/forms/text-field.tscl`), or every candidate when the name is ambiguous. What `componentIndex()` builds. |
| `LintConfig` | `clarusjs/compiler` | Each lint rule's level, built-in or a project's, keyed by rule name: what `lint()` takes. |
| `LintMessage` | `clarusjs/compiler` | A lint finding, at its 1-based line and column (`start`: its offset in the source). |
| `IconLookup` | `clarusjs/icons` | What an icon lookup found: the icon, or what's missing (the set, or the icon in it, with the closest names). |
| `LintConfig` | `clarusjs/compiler` | Each lint rule's level, built-in or a project's, keyed by rule name: what `lint()` takes. |
| `LintMessage` | `clarusjs/compiler` | A lint finding, at its 1-based line and column (`start`: its offset in the source). |
| `IconLookup` | `clarusjs/icons` | What an icon lookup found: the icon, or what's missing (the set, or the icon in it, with the closest names). |
