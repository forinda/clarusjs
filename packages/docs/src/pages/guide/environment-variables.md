---
title: "Environment variables"
group: "Build & deploy"
order: 2
description: "Which variables reach the browser and which stay on the server, .env files, and required variables, typed."
---

# Environment variables {since=0.17.0}

<p class="td-lead">Variables starting with <code>VITE_</code> reach the browser. Every other variable stays on the server.</p>

## On the server

Server code reads `process.env`. That covers `<script server>`, `load()`, endpoints, guards, `src/server.ts` and server routes.

```tscl [src/pages/account.tscl]
<script server>
  const res = await fetch(`${process.env.API_URL}/me`, { headers: { authorization: `Bearer ${process.env.API_KEY}` } })
  const me = await res.json()
</script>

<h1>Hello, {{ me.name }}</h1>
```

When a value is read depends on the route. A prerendered page reads it once, at `vite build`, and its value is baked into the HTML. A server route reads it on every request, from the host's environment. Either way, a secret read on the server reaches the browser only if you render it, or pass it to an island (see [below](#in-the-browser)).

## In the browser

A component's `<script>` runs in the browser, and so does `<script inline>`. There, `process.env` doesn't exist, and `import.meta.env` holds only the variables that start with `VITE_`, plus Vite's own `MODE`, `DEV`, `PROD`, `SSR` and `BASE_URL`. Vite writes them into the JavaScript at build time, so anyone can read them: never give a secret the `VITE_` prefix.

`VITE_` is Vite's default. With your own [`envPrefix`](https://vite.dev/config/shared-options#envprefix) in `vite.config.ts`, that prefix takes its place everywhere on this page: in what reaches the browser, the lint rule, the secret check and the `env` option.

```tscl [src/components/search-box.tscl]
<script>
  const endpoint = import.meta.env.VITE_SEARCH_URL
  let results = state([])
</script>
```

`clarusjs check` reports reading `process.env`, or an unprefixed `import.meta.env` variable, in a browser script. The rule is [`server-env-in-browser`](/guide/lint#rules), an error by default, because the value would be `undefined` there.

A value read on the server and handed to an island still reaches the browser: an island's props and state are written into the page. So is a module an island imports, with everything in it. Two build checks catch the common cases:

- **Server-only modules.** A file under `src/server/`, `src/server.ts`, one named `*.server.ts`, a loader (`*.load.ts`), a guard (`+guard.ts`), and `clarusjs/server` and `clarusjs/node` can't be imported by code that runs in the browser. The build (and the dev server, as an error overlay) names the module and what imports it. Use them from `load()`, an endpoint or `<script server>`, and pass the island only what it needs.
- **Secrets in the built site.** `vite build` fails when the value of a variable named like a secret (its name holds `KEY`, `SECRET`, `TOKEN`, `PASSWORD`, `PASSWD`, `PRIVATE`, `CREDENTIAL` or `AUTH`, in any case, and it doesn't start with the `envPrefix`) appears in any file under `dist/client`, naming the variable and the file.

## .env files

In development, at `vite build` and in `vite preview`, variables come from these files in the project folder. A later file wins:

| File | Loaded |
|---|---|
| `.env` | always |
| `.env.local` | always; keep it out of git |
| `.env.[mode]` | in that mode: `development` for `vite`, `production` for `vite build`, or `--mode staging` |
| `.env.[mode].local` | in that mode; keep it out of git |

`VITE_` variables go to `import.meta.env`, as Vite does. clarusjs puts every other variable in `process.env` for server code. A variable already set in the environment is never overridden, so the host's value wins over a file.

```sh [.env]
API_URL=https://api.example.com
API_KEY=dev-key
VITE_SEARCH_URL=/api/search
```

In production, the host sets the variables. `clarusjs serve` doesn't read `.env` files: use the host's settings, `docker run -e API_KEY=…`, or `node --env-file=.env node_modules/.bin/clarusjs serve`.

## Required variables, typed

Name the variables your site needs in the plugin's `env` option:

```ts [vite.config.ts]
clarusjs({
  env: {
    server: ['API_URL', 'API_KEY'],
    browser: ['VITE_SEARCH_URL'],
  },
})
```

`vite build` then fails while any of them is missing, naming each one. The dev server warns instead. A browser variable must start with `VITE_`. The build, the dev server and `clarusjs check` also write `.clarusjs/env.d.ts`, which declares each variable. Add the file to your tsconfig, with Vite's and Node's types, so `import.meta.env` and `process` are known at all (`pnpm add -D @types/node`):

```json [tsconfig.json]
{ "compilerOptions": { "types": ["vite/client", "node"] }, "include": ["src", ".clarusjs/env.d.ts"] }
```

They write it on every run {since=0.45.0}, declaring no variables while neither the app nor a [plugin](/reference/plugins) sets `env`, so the tsconfig in [Getting started](/guide/getting-started) includes it from the start.

`import.meta.env.VITE_SEARCH_URL` is then a `string`. On `process.env` the names are declared as Node declares its own, `string | undefined` and writable, so code that builds an environment (a `spawn()` call's `env`, a test that sets or deletes a variable) still type-checks; the build has checked they're set before the server answers, and an [env contract](/reference/env)'s `env.server` gives them as required values. A misspelled name is still allowed: `process.env.API_KYE` is `string | undefined`, as Node types every name, and `import.meta.env.VITE_SERCH_URL` is `any`, as Vite types every name it doesn't know. To have TypeScript reject unknown `import.meta.env` names, turn on Vite's `strictImportMetaEnv` in a declaration file with no imports:

```ts [src/vite-env.d.ts]
interface ViteTypeOptions {
  strictImportMetaEnv: unknown
}
```

A [typed contract](#typed-contracts) rejects a misspelled name on both sides: `env.server` and `env.browser` have only the names it declares.

## Typed contracts {since=0.34.0}

For validated values (URLs, numbers, one of a list, defaults) and variables that plugins declare, point `env` at the file holding an [env contract](/reference/env) instead of the lists: `clarusjs({ env: './src/env.ts' })`. It is checked at build, in dev and again when the server starts. `.clarusjs/env.d.ts` then declares the contract's names, the app's and each plugin's, so `process.env.DATABASE_URL` and `import.meta.env.VITE_SITE_NAME` are typed where you read them, without importing the contract {since=0.46.0}. A name with `.optional()` or `.default()` is `string | undefined`. Import the contract only for the parsed values (`env.server.POOL_SIZE` as a `number`).

## Variables clarusjs reads

On Node (`clarusjs serve`, and `createListener()`, the dev server and `vite preview` for `BODY_LIMIT`):

| Variable | Meaning |
|---|---|
| `PORT` | port for `clarusjs serve` (default 3000; `--port` wins) |
| `HOST` | interface for `clarusjs serve` (default `0.0.0.0`; `--host` wins) |
| `ORIGIN` | the site's public address, the origin of `request.url` (`--origin` wins; else [`site.url`](/guide/seo), else the `Host` header) |
| `ALLOWED_HOSTS` | without an origin, the `Host` names served besides `localhost` and IP addresses: `a.com,.b.com` or `*` (`--allowed-hosts` wins) |
| `BODY_LIMIT` {since=0.25.0} | the most a request body may hold, in bytes (default 1 MB, `1048576`). A larger declared body is answered `413`. It wins over the plugin's [`api.bodyLimit`](/reference/vite-plugin#apibodylimit). Anything but a positive whole number (`0`, `1.5MB`) stops the server at startup with an error naming it |
| `REQUEST_TIMEOUT` {since=0.41.0} | for `clarusjs serve` and `serve()`, the milliseconds a request has to arrive whole (default `30000`; `0`: no limit). Raise it for big uploads over slow links. Anything but a whole number of 0 or more stops the server at start. |
| `MAX_CONNECTIONS` {since=0.41.0} | for `clarusjs serve` and `serve()`, the most connections open at once; Node closes the ones past it (default: no limit). Anything but a whole number of 1 or more stops the server at start. |
| `COOKIE_SECRET` {since=0.41.0} | on every host (on Cloudflare, with the `nodejs_compat` flag, as for [env contracts](/reference/env)): the secrets that sign cookies set with [`signed: true`](/reference/server#signed), separated by commas (the first signs, all verify), each at least 32 characters. Only needed by a site that signs cookies. |

See [Deploying on Node](/guide/deploy#node).
