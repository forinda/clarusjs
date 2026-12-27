---
title: "clarusjs/testing"
group: "APIs"
order: 13
description: "clarusjs/testing: render a component in a Vitest DOM environment, its islands attached as on a page, and check what it sends its parent."
---

# clarusjs/testing {since=0.43.0}

Renders a component in a test as a page would: its server HTML goes in the document, and the page's island loader attaches every island in it, nested ones included. For tests only, in a DOM environment (`// @vitest-environment happy-dom`); no page imports it. Experimental. How to use it: [Test islands in Vitest](/guide/testing#test-islands-in-vitest).

```ts
import { cleanup, render, strip } from 'clarusjs/testing'
import type { Rendered, RenderOptions } from 'clarusjs/testing'
```

## render()

```ts
render(component: { render(props?, slots?, options?): string | Promise<string> }, options?: RenderOptions): Promise<Rendered>
```

`component` is the component's server side: `import * as counter from './counter.tscl?render'`. Every island attaches right away, whatever its `attach` mode. It rejects when an island fails to load or attach (the loader logs why), so a test never runs against an island that isn't wired.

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
