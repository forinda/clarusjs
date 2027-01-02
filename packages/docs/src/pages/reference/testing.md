---
title: "clarusjs/testing"
group: "APIs"
order: 13
description: "clarusjs/testing: render a component with its islands attached, as on a page, and call a route's load(), endpoint or guard without a build."
---

# clarusjs/testing {since=0.43.0}

Renders a component in a test as a page would: its server HTML goes in the document, and the page's island loader attaches every island in it, nested ones included. For tests only, in a DOM environment (`// @vitest-environment happy-dom`); no page imports it. How to use it: [Test islands in Vitest](/guide/testing#test-islands-in-vitest). It also calls a route's `load()`, endpoint or guard through the server's own handler, in Node, with no build: [`callLoad()`](#callload), [`callEndpoint()`](#callendpoint), [`callGuard()`](#callguard) {since=0.46.0}.

```ts
import { cleanup, render, strip } from 'clarusjs/testing'
import type { Rendered, RenderOptions } from 'clarusjs/testing'
```

## render()

```ts
render(component: { render(props?, slots?, options?): string | Promise<string> }, options?: RenderOptions): Promise<Rendered>
```

`component` is the component's server side: `import * as counter from './counter.tscl?render'`. Its type is `Renderable` {since=0.48.0}, for a helper that takes any component. Every island attaches right away, whatever its `attach` mode. It rejects when an island fails to load or attach (the loader logs why), so a test never runs against an island that isn't wired.

### RenderOptions

| Option | Type | Default | What it does |
|---|---|---|---|
| `props` | `object` | `{}` | The component's props |
| `slots` | `{ [name]: string \| (data) => string }` | | Slot names to HTML (`default` for `<slot />`) |
| `options` | `{ class?: string }` | | What the tag would add to the component's root |
| `attach` | `boolean` | `true` | `false` leaves the server HTML as it is, islands not attached |

### Rendered

| Member | What it is |
|---|---|
| `container` | The element holding the HTML, in `document.body` |
| `island` | The component's own `<cl-island>` (a top-level one), or `null` for a component with no browser code, even one with islands inside |
| `emitted()` | The values the islands passed to `emit()`, by event name, oldest first: `{ rate: [3, 1] }` |
| `models()` | The values the islands wrote to their models (`defModel()`), by name, oldest first |
| `rerender(props)` | Renders the component with new props and gives them to its island, state kept. A component with no island gets its new markup |
| `unmount()` | Removes the HTML and stops its islands' effects and listeners |

## cleanup()

```ts
cleanup(): void
```

Unmounts everything `render()` mounted. Call it after each test: `afterEach(cleanup)`.

## strip()

```ts
strip(html: string): string
```

The HTML without what clarusjs adds for the browser: hole and block markers, `<cl-island>` wrappers, and in tags, `data-cl-*` attributes and `cl-c-` scope classes (text that reads like one stays). For snapshots that change only when the markup a visitor sees does.

## callLoad() {since=0.46.0}

```ts
callLoad(mod: { load?(context): unknown }, call?: RouteCall): Promise<{ data: Returned | undefined; status: number; response: Response }>
```

Calls a page's `load()`, its `.load.ts` module as the test imports it, through the server's own handler, with no build. `data` is what `load()` returned (typed from it), or `undefined` when it answered with a `Response` such as `redirect()`. `status` is the answer's status (what `status()` set, a redirect's, an error's), and `response` is the server's answer, for its headers. With `method: 'POST'`, the module's own `POST` runs, and `fail()` renders the page again. A `load()` that throws rejects. In Node, with no DOM needed. How to use it: [Test routes](/guide/testing#test-routes).

### RouteCall

```ts
type RouteCall = { route?: string; params?: Record<string, string>; url?: string; method?: string; headers?: HeadersInit; cookies?: Record<string, string>; locals?: Partial<Locals>; body?: BodyInit | object | null }
```

- `route` is the path as the file names it (`/users/[id]`), filled in with `params`; a catch-all's (`[...slug]`) keeps its slashes. Or give `url`, with a query: the route is then its path (`/` with neither).
- `cookies` go on the request's `Cookie` header, and `locals` are what `handle()` would set. What the call adds to `locals` is copied back to the object given, whatever answered.
- `method` is `GET` by default. A write carries its URL's own `Origin` unless `headers` name one. A `body` that's a plain object or array is sent as JSON.

## callEndpoint() {since=0.46.0}

```ts
callEndpoint(mod: object, call?: RouteCall): Promise<Response>
```

Calls an endpoint module (`GET`, `POST`…) through the server's own handler: its schemas and the same-origin check on writes run, and a method it doesn't have is a 405. Gives its `Response`.

## callGuard() {since=0.46.0}

```ts
callGuard(mod: object, call?: RouteCall): Promise<Response | undefined>
```

Calls a `+guard.ts` module for a route in its folder (`route`), for any `method`: its `Response` when it refuses, `undefined` when it lets the request through.

## loadViews() {since=0.48.0}

```ts
loadViews(): Promise<void>
```

Registers the app's views, as a built server does when it loads, so `render()`, `renderDocument()` and `renderText()` from `clarusjs/views` find a view by its name in a test. It loads them through the clarusjs plugin in the Vite config Vitest reads; a second call does nothing more. See [Views](/guide/testing#views).

## waitUntilSettled() {since=0.48.0}

```ts
waitUntilSettled(): Promise<void>
```

Resolves once the work handed to `waitUntil()` has ended, work it started meanwhile included, and rejects with what failed since the last call: the error itself, or an `AggregateError` of several. `callEndpoint()` and the other calls answer before that work ends, as the server does, so a test that checks its effect (a mail sent, a row written) awaits this first:

```ts
import { callEndpoint, waitUntilSettled } from 'clarusjs/testing'
import * as signup from './signup.ts'

await callEndpoint(signup, { method: 'POST', body: { email: 'ada@example.com' } })
await waitUntilSettled()
```
