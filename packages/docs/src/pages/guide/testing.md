---
title: "Testing"
group: "Site quality"
order: 3
description: "Test what your components render and how their islands behave with Vitest, whole pages in a real browser with Playwright, and run both in CI with clarusjs check."
---

# Testing

<p class="lead">A component is HTML from the server plus, where it's interactive, a little JavaScript in the browser. Test the HTML and the islands with Vitest, whole pages in a browser with Playwright, and let <code>clarusjs check</code> catch type and template errors.</p>

The examples on this page are the files this site runs in its own tests, so they work as shown.

## Set up

Install Vitest and add the clarusjs plugin to its config: the plugin compiles the `.tscl` files your tests import, the same way Vite does for your site.

```sh
pnpm add -D vitest
```

<<< ../../../test/guide/vitest.config.example.ts [vitest.config.ts]

Keep Vitest's default `node` environment for tests of what a component renders: the plugin gives a test the server side of a component, the one with `render`, when it runs where a server would. [Island tests](#test-islands-in-vitest) pick a DOM environment in their own file.

## Test what a component renders

Import a component and call its `render(props, slots, options)`: it returns the HTML the server would send. Check what matters to you: the text, the attributes, what's escaped.

<<< ../../../test/guide/greeting.tscl [greeting.tscl]

<<< ../../../test/guide/greeting.test.ts [greeting.test.ts]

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

A small `mount` helper does what a page does: it puts the server's HTML in the document and attaches the island to it. Copy it into your tests:

<<< ../../../test/guide/mount.ts [mount.ts]

<<< ../../../test/guide/counter.tscl [counter.tscl]

<<< ../../../test/guide/counter.test.ts [counter.test.ts]

- **Interact** with the DOM: `button.click()`, or Testing Library and `user-event` if you use them.
- **`unmount()`** removes the island and stops its effects (the attach runs inside `scope()`), so tests don't leak into each other.
- **Slots and render options** go after the props, as `render` takes them: `mount(server, client, { title: 'Billing' }, { default: '<p>Due</p>' }, { class: 'wide' })`.
- **`update?.(props)`** gives the island new props, as a parent re-rendering it would. It's `undefined` when the island's attach returns none.
- `mount` attaches right away: an island's attach mode (`visible`, `interaction`) and its `data-cl-ready` attribute belong to the page's loader, which it skips.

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

## In CI

Run all three on every change:

```sh
pnpm exec clarusjs check   # type and template errors, at file.tscl:line:col
pnpm exec vitest run       # what components render, and islands
pnpm exec playwright test  # islands and accessibility, in a browser
```

## Not covered yet

- **Nested islands** (an island inside another, `[(x)]` between two islands, a parent island handling a child's event) are wired by the page's island loader, which isn't public, so `mount` doesn't connect them. Test those with Playwright.
- `tsc` has no type declarations for `.tscl?render` imports yet.

If you'd use a testing helper in clarusjs itself, say so in an issue.
