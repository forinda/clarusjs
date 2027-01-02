---
title: "Stability"
group: "Introduction"
order: 7
description: "What clarusjs 1.0 keeps stable under semver, what can still change in a minor, and how deprecations work."
---

# Stability

<p class="td-lead">clarusjs is at 1.0 and follows semver: what's listed below changes only in a major version. A minor version only adds, or deprecates with a warning first.</p>

## Stable under semver

- **The template syntax**: holes, `@if`, `@for`, `(event)`, `[prop]` and the rest of the [template syntax](/reference/template-syntax).
- **The script form**: `defProps()`, `defModel()`, `defEvents()`, `defContext()` and `defAttrs()` in a `<script lang="ts">`. See [inputs](/guide/inputs) and [placing passed attributes](/guide/components#placing-passed-attributes-defattrs).
- **The API directives**: `@input`, `@model`, `@event`, `@context` and `@attrs`, which declare the same API without a script. They stay supported as the alternative to the script form.
- **The Vite plugin's options**: `clarusjs({ ... })`. See [the Vite plugin](/reference/vite-plugin).
- **The documented exports** of `clarusjs` (`clarusjs/runtime`, `clarusjs/forms`, `clarusjs/fetch`, `clarusjs/navigation` and the others on the reference pages), except those marked experimental (below). The other packages stay 0.x for now: see [Other packages](#other-packages).
- **The CLI**: its documented commands, flags and exit codes. See [the CLI](/reference/cli).
- **The HTML contract's author-facing part**: the attributes and elements you write or style, such as `data-cl-swap`, `data-cl-persist`, `data-cl-reload`, `<cl-head>`, `data-cl-ready` and `data-cl-navigating`, the reserved `cl-c-` class prefix, and `<cl-island>` with its `a` attribute. A minor only adds to it.

A change to any of them comes with a changeset that says so, in the [release notes](/releases) for that version.

### Stable and experimental exports {since=0.32.0}

Each documented export carries a `@stability` tag in its JSDoc, which your editor shows on hover: `stable` for one that follows the rules above, `experimental` for one that can still change in a minor version.

Every documented export ships `stable` {since=0.43.0}: typed endpoints, the plugin API, env contracts, `clarusjs/node`'s middleware, the testing helpers, `clarusjs/fetch/cache` and the rest. Experimental is for what comes after 1.0, each such export marked so on its reference page. Only the compiler's component and icon helpers stay experimental, for tools that resolve components and icons the way the compiler does: `componentIndex()`, `ComponentNames`, `COMPONENT_DIRS`, `Library`, `libraryNames()`, `withLibraries()`, `checkIcons()`, `IconResolver` and `IconModuleReader` in `clarusjs/compiler`. They come in once a second tool (beyond the language server, which bundles its compiler) depends on them and their shape has held for a minor. `waitUntil()` and `schema()` are stable {since=0.48.0}. `compile()`, `lint()`, `applyFixes()`, `ClarusError` and `parse()` are stable, `parse()`'s syntax tree [additively](#the-syntax-tree-grows-additively). See [Compiler](/reference/compiler).

### The syntax tree grows additively {since=0.43.0}

`parse()` and its node types (`ParsedFile`, `TemplateNode`, `Attr` and the declarations) are stable, with one allowance for the template syntax growing: in a 1.x minor, a node may gain a new `type` and any node an optional field. An existing node type or field keeps its name, its type and what it means; one removed or changed waits for a major.

So a tool that walks the tree (a formatter, a linter, a docs generator) handles a `type` it doesn't know: it keeps that node's source as written, or skips it, rather than failing. With TypeScript, don't close a `switch` over `node.type` with an exhaustive `never` check: a minor that adds a type widens `TemplateNode`, and that check stops compiling. The ESLint and Prettier plugins work this way, so they keep working with a newer clarusjs minor.

### For compiled output only

`clarusjs/runtime/server` and the functions of `clarusjs/motion` are what the compiler's output imports: escaping and islands on the server, transitions in the browser. They are exported so compiled components can reach them, not for your own code: `classValue()` and `styleValue()` are in `clarusjs/runtime` too, and transitions are written as `@transition`. They change with the compiler, and aren't covered by semver. The `TransitionOptions` type from `clarusjs/motion`, for an options object you declare yourself, is stable.

## Other packages {since=0.48.0}

The 1.0 promise covers `clarusjs` itself. The other published packages stay at 0.x on purpose, each with its own version: in 0.x a minor version may change or remove an export, and says so in its release notes. Each comes in once its API has held for a while, with its exports pinned as `clarusjs`'s are.

- `@clarusjs/ai`: coding-agent tools
- `@clarusjs/content`: Markdown pages
- `@clarusjs/create-plugin`: `pnpm create @clarusjs/plugin`
- `@clarusjs/deploy`: Netlify, Vercel and Cloudflare adapters
- `@clarusjs/devtools`: devtools in `vite dev`
- `@clarusjs/editor`: the rich-text editor
- `@clarusjs/eslint-plugin`: ESLint rules
- `@clarusjs/language-server`: the editor language server
- `@clarusjs/prettier-plugin`: Prettier formatting
- `@clarusjs/theme-docs`: the docs theme
- `@clarusjs/ui`: the stylesheet for ui-primitives
- `@clarusjs/ui-primitives`: accessible behaviours and parts

The VS Code extension versions on its own too; its README says which clarusjs versions it supports.

## Deprecations

A stable part is renamed or removed in steps:

1. The old form keeps working for at least one minor version, with a warning.
2. `clarusjs migrate` rewrites your files to the new form. See [`clarusjs migrate`](/reference/cli#clarusjs-migrate).
3. The version that removes the old form marks the change **Breaking** in its release notes.

For example, `props()`, `model()`, `events()` and `context()` were renamed `defProps()`, `defModel()`, `defEvents()` and `defContext()` in 0.25. They kept working with a warning through 0.37, and are an error since 0.38; `clarusjs migrate --write` renames the calls.

## What can change in a minor

The markers between the server and the browser runtime (holes, `data-cl-e`, serialized props, the data and fragment files): a page and its runtime always come from the same build, and a navigation to a page from another build loads it normally, so no version marker is needed in the page. Also the runtime's internals, `clarusjs/runtime/server` and the functions of `clarusjs/motion` (above), anything marked `@internal`, generated names (they start with `__cl_`), the exact text of compiled output, and the size budgets.
