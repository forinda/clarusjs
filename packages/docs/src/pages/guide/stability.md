---
title: "Stability"
group: "Introduction"
order: 7
description: "What is stable in clarusjs before 1.0, what can still change, how deprecations work, and what 1.0 will freeze."
---

# Stability

<p class="td-lead">clarusjs is at 0.x. The way you write components is stable now. The rest of the public API can still change until 1.0, and each such change is announced.</p>

## Stable now

- **The template syntax**: holes, `@if`, `@for`, `(event)`, `[prop]` and the rest of the [template syntax](/reference/template-syntax).
- **The script form**: `defProps()`, `defModel()`, `defEvents()` and `defContext()` in a `<script lang="ts">`. See [inputs](/guide/inputs).
- **The API directives**: `@input`, `@model`, `@event` and `@context`, which declare the same API without a script. They stay supported as the alternative to the script form.

These change only by adding, or through a deprecation (below).

## Can change until 1.0

- **The Vite plugin's options**: `clarusjs({ ... })`. See [the Vite plugin](/reference/vite-plugin).
- **The documented exports**: `clarusjs/runtime`, `clarusjs/forms`, `clarusjs/fetch`, `clarusjs/navigation` and the others on the reference pages.
- **The CLI**: its commands and flags. See [the CLI](/reference/cli).
- **The HTML contract**: the markers and attributes in the server's HTML (`<cl-island>`, `data-cl-e` and the others) that the browser runtime reads.

A change to one of these comes with a changeset that says so, in the [release notes](/releases) for that version.

### Stable and experimental exports {since=0.32.0}

Each documented export carries a `@stability` tag in its JSDoc, which your editor shows on hover: `stable` for one expected to reach 1.0 as it is, `experimental` for one still being shaped by its first users. These are experimental now:

- **Typed endpoints**: `defineHandler()`, `eventStream()` and their types in `clarusjs/server`; `api()`, `upload()`, `events()` and `ndjson()` in `clarusjs/fetch`; the plugin's `api` option. See [API routes](/guide/api-routes).
- **`setHash()`** in `clarusjs/navigation`.
- **The compiler's helpers** in `clarusjs/compiler`: `componentIndex()`, `COMPONENT_DIRS`, `libraryNames()`, `withLibraries()` and `checkIcons()`. `compile()`, `lint()`, `applyFixes()`, `ClarusError` and `parse()` are stable, `parse()`'s syntax tree [additively](#the-syntax-tree-grows-additively) {since=0.43.0}. See [Compiler](/reference/compiler).

- **The plugin API**: `clarusjs/plugin` and `clarusjs/plugin/testing`, and the values plugins provide (`App`, `Platform` and their makers). See [Plugins](/reference/plugins).
- **Env contracts**: `clarusjs/env`. See [Env contracts](/reference/env).
- **Your own server**: `createMiddleware()`, `toRequest()`, `sendResponse()` and `NodePlatform` in `clarusjs/node`; `serve()` and `createListener()` are stable. See [clarusjs/node](/reference/node).
- **Folders of pages and endpoints**: the plugin's `pages` folders and `api.dirs`, and a folder's `+config.ts` (`EndpointConfig`).
- **`Typed<T>`** in `clarusjs/forms`.

1.0 freezes every export that is `stable` then; one still `experimental` stays marked so on its reference page.

### The syntax tree grows additively {since=0.43.0}

`parse()` and its node types (`ParsedFile`, `TemplateNode`, `Attr` and the declarations) are stable, with one allowance for the template syntax growing: in a 1.x minor, a node may gain a new `type` and any node an optional field. An existing node type or field keeps its name, its type and what it means; one removed or changed waits for a major.

So a tool that walks the tree (a formatter, a linter, a docs generator) handles a `type` it doesn't know: it keeps that node's source as written, or skips it, rather than failing. With TypeScript, don't close a `switch` over `node.type` with an exhaustive `never` check: a minor that adds a type widens `TemplateNode`, and that check stops compiling. The ESLint and Prettier plugins work this way, so they keep working with a newer clarusjs minor.

### For compiled output only

`clarusjs/runtime/server` and the functions of `clarusjs/motion` are what the compiler's output imports: escaping and islands on the server, transitions in the browser. They are exported so compiled components can reach them, not for your own code: `classValue()` and `styleValue()` are in `clarusjs/runtime` too, and transitions are written as `@transition`. They change with the compiler, and aren't part of what 1.0 freezes. The `TransitionOptions` type from `clarusjs/motion`, for an options object you declare yourself, is stable.

## Deprecations

A stable part is renamed or removed in steps:

1. The old form keeps working for at least one minor version, with a warning.
2. `clarusjs migrate` rewrites your files to the new form. See [`clarusjs migrate`](/reference/cli#clarusjs-migrate).
3. The version that removes the old form marks the change **Breaking** in its release notes.

For example, `props()`, `model()`, `events()` and `context()` were renamed `defProps()`, `defModel()`, `defEvents()` and `defContext()` in 0.25. They kept working with a warning through 0.37, and are an error since 0.38; `clarusjs migrate --write` renames the calls.

## What 1.0 will freeze

From 1.0, under semver, these change only in a major version:

- the template syntax and the script form;
- the Vite plugin's options;
- the documented exports, of `clarusjs` and of the content, theme and ui packages;
- the CLI's documented commands, flags and exit codes;
- the HTML contract: server HTML from one 1.x release keeps working with the runtime of a later 1.x release, and a minor only adds to it (no version marker is needed in the page).

Not frozen: the runtime's internals, `clarusjs/runtime/server` and the functions of `clarusjs/motion` (above), anything marked `@internal`, generated names (they start with `__cl_`), the exact text of compiled output, and the size budgets.
