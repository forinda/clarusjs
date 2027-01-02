---
title: "Testing"
group: "Site quality"
order: 3
description: "Test what components render and how islands behave with Vitest, whole pages in a real browser with Playwright, and run both in CI with clarusjs check."
---

# Testing

<p class="td-lead">A component is HTML from the server plus, where it's interactive, a little JavaScript in the browser. Test the HTML, the islands and what your routes answer with Vitest, whole pages in a browser with Playwright, and let <code>clarusjs check</code> catch type and template errors.</p>

The examples on this page are a small app this site runs in its own tests, `clarusjs check` included, so they work as shown.

## Set up

Install Vitest and give it its settings in `vite.config.ts`: Vitest reads that file too, so the clarusjs plugin compiles the `.tscl` files your tests import with the same options as your site.

```sh
pnpm add -D vitest
```

<<< ../../../test/guide/vite.config.ts [vite.config.ts]

Tests sit next to what they test, in `src/`: `src/components/greeting.test.ts` tests `src/components/greeting.tscl`. A separate `vitest.config.ts` works too, as long as it passes the plugin the same options (`mergeConfig` with your Vite config does): a route that's `'server'` in one but not in the other behaves differently in tests.

Keep Vitest's default `node` environment for tests of what a component renders: the plugin gives a test the server side of a component, the one with `render`, when it runs where a server would. [Island tests](#test-islands-in-vitest) pick a DOM environment in their own file.

## Test what a component renders

Import a component and call its `render(props, slots, options)`: it returns the HTML the server would send. Check what matters to you: the text, the attributes, what's escaped.

<<< ../../../test/guide/src/components/greeting.tscl [greeting.tscl]

<<< ../../../test/guide/src/components/greeting.test.ts [greeting.test.ts]

- **`props`** are the component's inputs.
- **`slots`** map slot names to HTML: `default` for `<slot />`, and a name for each named slot.
- **Attributes written on a tag** land on the component's root: `id`, `aria-*` and `data-*` arrive with the props (`render({ name: 'Ada', id: 'welcome' })`), and `class` in the options (`{ class: 'hero' }`). See [Components](/guide/components#attributes-on-a-component).
- `render` can return a promise (a component that awaits data does): `await` it either way.

## Test islands in Vitest

An island's browser code runs in Vitest too, in a DOM environment such as happy-dom (or jsdom): click, type and check the result in milliseconds, without building the site.

```sh
pnpm add -D happy-dom
```

Two things change in a test file that runs in a DOM environment:

- **Say so on its first line**: `// @vitest-environment happy-dom`. Your `node` tests stay as they are.
- **There, importing `x.tscl` gives the browser side** of the component, its `attach` (a component with no browser code gives nothing). Import `x.tscl?render` for the server side, its `render`.

`clarusjs/testing` {since=0.43.0} does what a page does: `render()` puts a component's server HTML in the document, and the page's own island loader attaches every island in it, nested ones included, so a child's `[(value)]` and events reach its parent as they would on a page.

<<< ../../../test/guide/src/components/testing.test.ts [testing.test.ts]

- **`render(component, { props, slots, options, attach })`** takes the server side (`x.tscl?render`). `attach: false` leaves its HTML as it is. That HTML is rendered as the server does for resources: a `resource()` shows its loading state (or its `initial`) and fetches nothing, as the island's own does once attached. Stores show their current values, as when an island renders a child in the browser: for the exact HTML the server sends, render in a `node` test.
- **`container`** holds the HTML, in `document.body`; `island` is the component's own `<cl-island>`.
- **`emitted()` and `models()`** list what the islands sent their parent: the values passed to `emit()`, and those written to a `defModel()`, by name, oldest first.
- **`rerender(props, slots?)`** gives the island new props, state kept, as a parent re-rendering it would. With nothing attached (`attach: false`, or a component with no island), the new markup goes in, new slots included. **`unmount()`** removes it and stops its effects; `cleanup()` unmounts everything, after each test, and empties `clarusjs/fetch`'s keyed cache {since=0.48.0}, so the next test's resources fetch with its own stubs. A store's value is module state: set it back in a `beforeEach`, as the test that changed it can't know who reads it next.
- **`strip(html)`** takes out what clarusjs adds for the browser (markers, `<cl-island>`, `data-cl-*`, `cl-c-` classes), for snapshots.
- Every island attaches right away by default. **`attach: 'modes'`** {since=0.48.0} keeps each island's attach mode instead, as the page's loader runs it: an `attach="interaction"` island stays unwired until its first use (the use is replayed once it attaches), and an `attach="idle"` one attaches a moment later. **`attach()`** attaches the islands still waiting, or one you pass: the way to test an `attach="visible"` island, as happy-dom never reports an element in view.

<<< ../../../test/guide/src/components/attach-modes.test.ts [attach-modes.test.ts]

- **`@transition` blocks** enter and leave as on a page, but nothing animates in happy-dom: the classes come and go over two frames and the branch is in or out, with no timers to advance.

### Without it

A small `mount` helper does the same for one island, without the loader: it puts the server's HTML in the document and attaches the island to it. Copy it into your tests:

<<< ../../../test/guide/src/components/mount.ts [mount.ts]

<<< ../../../test/guide/src/components/counter.tscl [counter.tscl]

<<< ../../../test/guide/src/components/counter.test.ts [counter.test.ts]

- **Interact** with the DOM: `button.click()`, or Testing Library and `user-event` if you use them.
- **`unmount()`** removes the island and stops its effects (the attach runs inside `scope()`), so tests don't leak into each other.
- **Slots and render options** go after the props, as `render` takes them, and are typed by it (`Parameters<S['render']>`), so a wrong prop is a `clarusjs check` error: `mount(server, client, { title: 'Billing' }, { default: '<p>Due</p>' }, { class: 'wide' })`.
- **`update?.(props)`** gives the island new props, as a parent re-rendering it would. It's `undefined` when the island's attach returns none.
- `mount` attaches right away: an island's attach mode (`visible`, `interaction`) and its `data-cl-ready` attribute belong to the page's loader, which it skips.

## Test pages and endpoints

Build the site once in a test file, then send its handler requests: the handler `vite build` writes, `dist/server/index.mjs`, answers a [`Request`](https://developer.mozilla.org/docs/Web/API/Request) with a `Response`, as it does when deployed. Guards, `handle()`, `load()`, cookies, redirects and endpoints all run, with no server and no port.

<<< ../../../test/guide/src/routes.test.ts [src/routes.test.ts]

- **It's what you ship:** a page that throws answers your 500 page, as in production, and static pages are prerendered into `dist/client` too, if you want to read them.
- **Cookies and headers** go on the `Request`. A route that reads them must be `'server'` (`routes` in `vite.config.ts`), as when deployed.
- **A `POST` (or other write) with a `Cookie` and no `Origin` is refused** with a 403: it looks like a cross-site form. Send `origin` as a browser would, as the last test does.
- **`vi.mock()` doesn't reach the built server**, which is bundled: give it test data through its environment variables, or mock the service it calls over the network. To mock a module, [test the route on its own](#test-routes).
- **Not in the handler:** the `redirects` option and `_headers` are files in `dist/client` your host applies; read them there, or test them in a browser.

## Test routes {since=0.46.0}

To test many routes quickly, without a build, call a page's `load()`, an endpoint or a guard with `callLoad()`, `callEndpoint()` and `callGuard()` from `clarusjs/testing`. Each sends one request through the server's own handler, for the module your test imports. The cookie jar, `status()`, [`cache()`](/reference/server#cache), the same-origin check on writes, an endpoint's schemas and `handle()`'s locals all work as they do on the server. And because the module is your test's own import, `vi.mock()` reaches what it imports: the database module, the mailer.

<<< ../../../test/guide/src/route-units.test.ts [src/route-units.test.ts]

- **`route`** is the path as the file names it (`/workspace/[workspaceId]/services`), with its `params`; a catch-all's (`[...slug]`) keeps its slashes. Or give the `url` itself, with a query: the route is then its path.
- **`callLoad()`** gives `data`, what `load()` returned (`undefined` when it answered with a `Response`, such as `redirect()`), the `status`, and the server's `response`, for its headers (`Set-Cookie`, `Cache-Control`). With `method: 'POST'` it runs the page's own `POST`, and a `fail()` renders the page again, as on the server. A `load()` that throws rejects.
- **`callEndpoint()`** gives the endpoint's `Response`: 405 for a method it doesn't have, 403 for a write from another site. A write carries its URL's own `Origin` unless `headers` name one, as a form on the page would. A `body` that's a plain object or array is sent as JSON.
- **`callGuard()`** gives the guard's `Response` when it refuses, `undefined` when it lets the request through.
- **`signal`** {since=0.46.0} becomes the request's `signal`. An endpoint that answers with an event stream is still open when `callEndpoint()` returns: read it while it's open, then abort the signal, as a visitor leaving the page does on the server. Without it, the test waits on `reader.read()` and the stream's timers keep running after the test ends.

  ```ts
  const stop = new AbortController()
  const answer = await callEndpoint(live, { route: '/live', locals: { user }, signal: stop.signal })
  const reader = answer.body!.getReader()
  expect(new TextDecoder().decode((await reader.read()).value)).toContain('event: hello')
  stop.abort() // request.signal aborts: the endpoint stops the stream
  ```
- **`platform`** {since=0.48.0} is what the host passes the handler, an adapter's `platform` (Cloudflare's `{ env, ctx }`), for a route that reads it. **`app`** sets values plugins provide on [`app`](/reference/plugins#provide) (`app: { db: fakeDb }`) for that call only: the provider itself doesn't run, and what was there before comes back after the call.
- **The context's `fetch()`** reaches only the route the call runs: a request to another of the site's routes answers 404. Mock what the route fetches, or test that route with a call of its own.
- **`waitUntilSettled()`** {since=0.48.0} waits for the work a route handed to [`waitUntil()`](/guide/background-work): the calls answer before it ends, as the server does. It rejects with what failed (an `AggregateError` for several), so a test sees a failure that would otherwise only be logged: `await callEndpoint(signup, { method: 'POST' })`, then `await waitUntilSettled()`, then check the mailer.
- **`locals`** is what `handle()` would have put there, such as the signed-in user, typed by your [`Locals`](/reference/server#locals). What the call adds to it (a guard's `locals.nav`) is copied back to the object you pass, whatever answered.
- **Not covered:** the route table, your `src/server.ts` and the layouts around a page. For the whole pipeline, test the built handler as shown above.

## Views {since=0.48.0}

[`render()`](/reference/server#render) from `clarusjs/views` finds a view by its name in the views a built server registers when it loads. A test isn't a built server, so code that renders a view by name (an email, say) first calls `loadViews()` from `clarusjs/testing`, which registers them through the clarusjs plugin in your Vite config:

<<< ../../../test/guide/src/emails/views.test.ts [src/emails/views.test.ts]

- **One view by itself:** import it (`./welcome-mail.tscl?render`) and [render it](#test-what-a-component-renders), without names.
- **`renderDocument()`'s `<style>`:** Vitest leaves CSS out unless its config says `css: true`, so a view's CSS comes back empty; clarusjs warns when it does. Set `test: { css: true }` to test it.

## Test islands in a browser

Pages, navigation, and anything that needs real layout or a real browser are tested in one. Playwright drives a real browser against your built site; `@axe-core/playwright` checks each page for accessibility problems while you're there (see [Accessibility](/guide/accessibility)).

```sh
pnpm add -D @playwright/test @axe-core/playwright
pnpm exec playwright install chromium
```

Point Playwright at your built site: it builds and serves it before the tests run.

<<< ../../../e2e/playwright.config.example.ts [playwright.config.ts]

Then test what a visitor does. Here `counter` is an island on this site's home page; use one of yours:

<<< ../../../e2e/guide-testing.spec.ts [e2e/counter.spec.ts]

- **Wait for the island to attach** before you interact: `data-cl-ready` appears on its `<cl-island>` once its JavaScript has run.
- **Test the built site**, not the dev server: it's what you ship, and it's what `vite preview` serves.
- **`<html lang>` for axe**: a page that isn't a whole document is put in one with `<html lang="en">`. A page in another language renders its own document, or uses a [layout](/guide/layouts) that does.

## Environment variables

Set a variable for one test with Vitest's `vi.stubEnv()`, and undo it after each test with `vi.unstubAllEnvs()`. An [env contract](/reference/env)'s `env.server` reads `process.env` again when a variable it names has changed {since=0.48.0}, so a stub set in a later test is what it gives:

```ts
import { afterEach, expect, test, vi } from 'vitest'
import { env } from './env.ts'

afterEach(() => vi.unstubAllEnvs())

test('uses the staging API', () => {
  vi.stubEnv('API_URL', 'https://staging.example.com')
  expect(env.server.API_URL).toBe('https://staging.example.com')
})
```

The build checks a contract's required variables; a test doesn't, until it reads `env.server`, which throws naming each one that's missing or invalid.

## Coverage

Vitest measures coverage with a provider you add, at Vitest's own version:

```sh
pnpm add -D @vitest/coverage-v8
pnpm exec vitest run --coverage --coverage.include='src/**'
```

A component's coverage {since=0.43.0} counts the lines of its `<script>`, at their own line numbers in the `.tscl`: the source map the compiler writes leaves out the lines it adds itself (props, guards, the template's code), so none of them shows as uncovered. Code in the template (`{{ }}` holes, an `(event)`'s statement) isn't counted; test it through what the component renders. Vitest's text table leaves out fully covered files; to list them, set `coverage: { reporter: [['text', { skipFull: false }]] }` in the `test` section of `vite.config.ts`.

## In CI

Run all three on every change:

```sh
pnpm exec clarusjs check   # type and template errors, at file.tscl:line:col; your tests' too
pnpm exec vitest run       # what components render, islands, pages and endpoints
pnpm exec playwright test  # islands and accessibility, in a browser
```

On GitHub Actions, one job does it. Playwright's browser and the system libraries it needs are installed in the job, and on a failure its `test-results` folder is kept as an artifact you can download from the run:

```yaml [.github/workflows/test.yml]
name: Test
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: pnpm/action-setup@v6 # pnpm's version: "packageManager" in package.json
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm exec clarusjs check
      - run: pnpm exec vitest run
      - run: pnpm exec playwright install --with-deps chromium
      - run: pnpm exec playwright test
      - if: failure()
        uses: actions/upload-artifact@v7
        with:
          name: playwright-report
          path: test-results
```

`pnpm/action-setup` fails when `package.json` has no `packageManager` field (`"packageManager": "pnpm@10.0.0"`); without one, give the version in the step: `with: { version: 10 }`.

`clarusjs check` type-checks the tests in `src/` as well: a `render()` called with a prop the component doesn't take is an error. So are props passed to an `x.tscl?render` import {since=0.43.0}, except on Windows, where a file name can't hold the `?` the check needs, and under `"moduleResolution": "NodeNext"`, which adds no extension to look it up: there they aren't checked, so test what a component renders in a `node` test, which imports `x.tscl`. For your editor, add `.clarusjs/render.d.ts` (written by `clarusjs check`) to your tsconfig's `include`, next to `views.d.ts`.

Plain `tsc` (and your editor) types a test's `.tscl` imports too, through the modules `clarusjs check` writes, once your tsconfig includes them: see [plain tsc](./type-checking.md#plain-tsc). In CI, run `clarusjs check`, which writes them first.

## With a coding agent

`npx @clarusjs/ai agents` writes clarusjs's section of your `AGENTS.md`, its testing conventions included: tests next to what they test, `render()` in Vitest's `node` environment, islands with `mount` in a DOM one, pages through the built handler, the built site in Playwright after `data-cl-ready`. An agent that reads it writes tests the way this page does. [AI coding](/guide/ai-coding) has the rest of the setup.

## Not covered yet


- **Navigation**: happy-dom has no Navigation API, so `navigate()` and `setSearch()` fall back to `location.assign()` and `location.replace()`, which happy-dom carries out quietly: `location` changes, but `currentUrl` stays where it was, no page is fetched and `beforeNavigate` doesn't run. In Vitest, check that an island asked to go somewhere by spying on them (`vi.spyOn(location, 'assign')`); test the navigation itself in Playwright.
