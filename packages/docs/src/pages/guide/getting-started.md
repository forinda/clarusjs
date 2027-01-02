---
title: "Getting started"
group: "Introduction"
order: 3
description: "Create a clarusjs project with Vite (or from a Vite template), write your first page and run it."
---

# Getting started

<p class="td-lead">clarusjs is a Vite plugin plus a small runtime. You need Node 22.12 or later.</p>

## Create a project

Make a folder, create its `package.json`, and install clarusjs with Vite:

<pm [commands]="['sh mkdir my-site && cd my-site', 'init', 'add clarusjs', 'add -D vite']" />

In `package.json`, make the project an ES module and add the scripts you'll run:

```json [package.json]
{
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  }
}
```

Keep the other fields `init` wrote, and the `dependencies` the installs added.

## Configure Vite

<<< ../../../test/getting-started/vite.config.ts [vite.config.ts]

## Write a page

Every `.tscl` file under `src/pages` is a route: `src/pages/index.tscl` is `/`, and `src/pages/guide/intro.tscl` is `/guide/intro`.

<<< ../../../test/getting-started/src/pages/index.tscl [src/pages/index.tscl]

That's a whole site. There's no `index.html` and no `main.ts`: pages are `.tscl` files, and clarusjs adds the scripts a page needs.

```text
my-site/
├── package.json
├── vite.config.ts
└── src/
    └── pages/
        └── index.tscl
```

## Run it

<pm [commands]="['run dev      # dev server at http://localhost:5173, pages rendered on each request', 'run build    # the static site, in dist/client/', 'run preview  # serve the build to check it']" />

While the dev server runs, saving a file updates the open page in place: an island is swapped and keeps its state, and a page, layout or component the server renders is updated without losing the scroll position, focus or what you typed (see [Islands](/guide/islands#editing-an-island)).

**In VS Code**, install the [clarusjs extension](https://marketplace.visualstudio.com/items?itemName=forinda.clarusjs-vscode): highlighting, errors as you type, completion and hover in `.tscl` files, and snippets. Other editors: [Editor support](/guide/editor).

## Test it

Add Vitest, and a `test` script to `package.json` (`"test": "vitest run"`):

<pm [commands]="['add -D vitest']" />

A `.tscl` file's `render()` gives the HTML it renders, so a test next to the page checks it:

<<< ../../../test/getting-started/src/pages/index.test.ts [src/pages/index.test.ts]

<pm [commands]="['run test']" />

Vitest reads `vite.config.ts`, so tests compile `.tscl` files as the site does. [Testing](/guide/testing) has islands, pages with data, endpoints, the browser and CI.

Next: [project structure](/guide/project-structure) for where components, styles and data go, [layouts](/guide/layouts) for the page around your content, [icons](/guide/icons) to add any Iconify icon with no JavaScript, or the [Learn path](/learn/first-page) to build a site step by step.

## From a Vite template

Started with `create vite`? Pick the **Vanilla** template (TypeScript or JavaScript), then add clarusjs to it:

<pm [commands]="['create vite my-site    # choose Vanilla', 'sh cd my-site', 'add clarusjs']" />

1. Add `vite.config.ts` with the plugin, as above.
2. Delete `index.html` and the template's `src/` files (`main.ts`, `counter.ts`, `style.css` and the images): clarusjs doesn't use them, and `src/pages/index.tscl` takes over `/`.
3. Write your first page in `src/pages/index.tscl`.

The template's `package.json` already has the `dev`, `build` and `preview` scripts.

## TypeScript or JavaScript

Both work: island scripts are JavaScript either way, and `@input` types are checked by `clarusjs check` (see [Type checking](./type-checking.md)). The config is for your editor and the checker. It needs TypeScript, and Node's types for server code:

<pm [commands]="['add -D typescript @types/node']" />

::: code-group
```json [tsconfig.json]
{
  "compilerOptions": {
    "strict": true,
    "target": "ES2023",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "types": ["vite/client", "node"],
    "allowImportingTsExtensions": true,
    "noEmit": true,
    "skipLibCheck": true,
    "rootDirs": [".", ".clarusjs/types", ".clarusjs/virtual"],
    "paths": { "~/*": ["./src/*", "./.clarusjs/virtual/src/*"] }
  },
  "include": ["src", ".clarusjs/virtual", ".clarusjs/views.d.ts", ".clarusjs/routes.d.ts", ".clarusjs/endpoints.d.ts", ".clarusjs/render.d.ts", ".clarusjs/plugins.d.ts", ".clarusjs/env.d.ts"]
}
```
```json [jsconfig.json]
{
  "compilerOptions": {
    "checkJs": true,
    "target": "ES2023",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "types": ["vite/client", "node"],
    "allowImportingTsExtensions": true,
    "noEmit": true,
    "skipLibCheck": true,
    "rootDirs": [".", ".clarusjs/types", ".clarusjs/virtual"],
    "paths": { "~/*": ["./src/*", "./.clarusjs/virtual/src/*"] }
  },
  "include": ["src", ".clarusjs/virtual", ".clarusjs/views.d.ts", ".clarusjs/routes.d.ts", ".clarusjs/endpoints.d.ts", ".clarusjs/render.d.ts", ".clarusjs/plugins.d.ts", ".clarusjs/env.d.ts"]
}
```
:::

- **`moduleResolution: "Bundler"`** resolves imports the way Vite does, including `clarusjs/navigation` and the other entry points.
- **`types`** brings in Vite's types for `import.meta.env` (`MODE`, `DEV` and your `VITE_` variables) and Node's for `process.env` in server code (`@types/node`, installed above). Without it, `tsc`, your editor and `clarusjs check` report `Cannot find name 'process'` and `Property 'MODE' does not exist`.
- **`allowImportingTsExtensions`** lets a page or component import `../data.ts` with its extension, as Vite allows. A JavaScript project needs it too: the modules `clarusjs check` writes to `.clarusjs/virtual` import each other that way. It takes `noEmit`.
- **`.clarusjs/`** holds the types `clarusjs check` writes: `views.d.ts` (for [`render()`](/reference/runtime)) and `routes.d.ts` (for [`href()`](./navigation.md#typed-routes)) and `endpoints.d.ts` (for [`api()`](/guide/api-routes#calling-it-api)) and `render.d.ts` (for a test's [`x.tscl?render`](/guide/testing) import) and `env.d.ts` (your [environment variables](/guide/environment-variables#required-variables-typed)) and `plugins.d.ts` (what [plugins provide](/reference/plugins#provide)), and `types/`, each route folder's `./$types` (its [params](/guide/api-routes#typed-params-types) {since=0.38.0}), and `virtual/`, a typed module for each component, so a `.ts` file's `import { render } from './card.tscl'` has the component's real types (see [Plain tsc](./type-checking.md#plain-tsc)). `rootDirs` joins both folders to `src`, and the second `~/*` path finds a component imported through the alias there. Including them gives your editor the same errors as the checker. Run `clarusjs check` once to create them, again after you change a component's inputs (dev and build don't write them), and add the folder to `.gitignore`:

```sh
# .gitignore
.clarusjs/
```

### Path aliases

`~/` is `src/`, built in: `@import userCard from '~/components/user-card.tscl'` works from any folder, in templates, island scripts and `.load.ts` files. Other aliases come from your config's `paths` (like `"@/*": ["./src/*"]`) and from Vite's `resolve.alias`; dev, build and `clarusjs check` resolve them the same way. The `paths` entry for `~/*` above is for your editor and plain `tsc`, which don't know the built-in one. A project that maps `~` itself, to another folder (`"~/*": ["./src/client/*"]` in `paths`, or `~` in `resolve.alias`), gets its own mapping everywhere instead {since=0.44.4}. An import that no file, package or alias matches is an error at its `@import`.

In JavaScript, `checkJs` turns on type errors in `.js` files, from JSDoc types and the generated ones; leave it out for hints without errors. `clarusjs check` reads either file.
