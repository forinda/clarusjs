---
title: "Template engines"
group: "Server & APIs"
order: 10
description: "Render emails and other server-side HTML with EJS, Handlebars or another template engine you already use, through render(), next to your .tscl views."
---

# Template engines {since=0.45.0}

<p class="td-lead">Server code renders <code>.tscl</code> views with <a href="/reference/server#render"><code>render()</code></a>. An engine lets it render templates in another language too, such as EJS for emails, with the library you already use. clarusjs ships no engine and depends on none: you give it a few lines that call the library.</p>

An engine is a file extension and a module. Its files under `src/` become views, named like `.tscl` ones (`src/emails/welcome.ejs` is `'emails/welcome'`). `render(name, data)` passes each one's text to the module.

## EJS

The module's default export renders a template's text with the data. It runs in the built server, so it's a file, not a function in the config:

<<< @/src/engines/ejs.ts [src/engines/ejs.ts]

```ts [vite.config.ts]
clarusjs({ engines: [{ extension: '.ejs', module: './src/engines/ejs.ts' }] })
```

Templates are files under `src/`, kept out of the page folders (a template there is a view, never a page):

<<< @/src/emails/welcome.ejs [src/emails/welcome.ejs]

Server code renders one by name, here in an endpoint:

<<< @/src/pages/api/demo-email.ts [src/pages/api/demo-email.ts]

[`/api/demo-email?name=Ada&plan=Pro`](/api/demo-email?name=Ada&plan=Pro) renders it on this site.

**EJS includes are written from `src/`** (`<%- include('/emails/parts/footer.ejs') %>`, with `root: '/src'` as above). EJS looks up a relative include on disk, where the build's templates aren't, so a relative one is read only from the template `render()` was given, not from inside another include.

The module gets the template's text, the data, and a context:

- **`file`**: the template's path from the app root, `/src/emails/welcome.ejs`.
- **`load(path, from?)`**: another of the engine's templates, for includes and partials. Its path is from the root, or relative to `from` (another template's file, for a nested include) or this one, with or without the extension. It never reads outside the engine's templates, and gives `undefined` when there's none. The templates come with the build, so includes work without a filesystem.

## Handlebars

The same shape, with its partials registered from `load()`:

```ts [src/engines/handlebars.ts]
import Handlebars from 'handlebars'
import type { EngineRender } from 'clarusjs/views'

const PARTIALS = ['parts/footer'] // {{> parts/footer}}: src/emails/parts/footer.hbs, beside the template

const render: EngineRender = (template, data, { load }) => {
  const hbs = Handlebars.create()
  for (const name of PARTIALS) hbs.registerPartial(name, load(`./${name}`) ?? '')
  return hbs.compile(template)(data)
}

export default render
```

```ts [vite.config.ts]
clarusjs({ engines: [{ extension: '.hbs', module: './src/engines/handlebars.ts' }] })
```

## From a plugin

A [plugin](/reference/plugins) adds an engine with `ctx.extend()`, its module by an absolute path:

```ts
import { fileURLToPath } from 'node:url'
import { definePlugin } from 'clarusjs/plugin'

export default definePlugin({
  name: 'ejs-engine',
  clarusjs: { setup(ctx) { ctx.extend({ engines: [{ extension: '.ejs', module: fileURLToPath(new URL('./render.js', import.meta.url)) }] }) } },
})
```

The app's engine for an extension wins over any plugin's. Otherwise it's an error when two plugins add one extension, when one plugin adds it with two modules, or when the app's `engines` lists it twice. A plugin adding the same engine twice adds it once. An engine on `.tscl` or on a page source's extension is an error too.

## Types

`clarusjs check` adds each template to `.clarusjs/views.d.ts`, so `render()` takes its name. A template declares no inputs, so its data is any object, where a `.tscl` view's props are checked.

## What to know

- **Escaping is the engine's.** clarusjs inserts what the engine returns as it is. EJS's `<%= %>` and Handlebars' `{{ }}` escape; `<%- %>` and `{{{ }}}` don't, so keep those for your own HTML.
- **Never render a name or a template from request data.** An engine runs the code in its templates.
- **Server code only.** Pages and components stay `.tscl`: islands, routing and the page's HTML depend on it.
- **The engine's library is yours,** and the built server imports it from `node_modules` where it runs: put it in `dependencies`. The Vercel and Cloudflare adapters bundle the server with its dependencies instead. EJS uses Node's `fs` and `path`, so on Cloudflare Workers pick a pure one, such as Handlebars or Mustache.
- `vite build` and `clarusjs check` warn when an engine has no templates under `src/`, and when a template is in a page folder.
