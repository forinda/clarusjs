---
title: "Context"
group: "Templates"
order: 8
description: "A component provides values with provide(); components inside it read them with defContext(), without props on every one."
---

# Context

<p class="td-lead">A component can hand values to every component rendered inside it, at any depth, without the page passing props to each one. Tabs, menus and radio groups use it so their parts know the selection.</p>

```ts [src/context.ts]
import { contextKey } from 'clarusjs/runtime'
export const tabsKey = contextKey<{ value: string }>('tabs')
```

::: code-group
```tscl [TypeScript]
{{-- components/tab-group.tscl --}}
<script lang="ts">
  import { tabsKey } from '../context.ts'
  const { value } = defProps<{ value: string }>()
  provide(tabsKey, { value })
</script>
<div class="tabs"><slot /></div>

{{-- components/tab-panel.tscl --}}
<script lang="ts">
  import { tabsKey } from '../context.ts'
  const { value } = defProps<{ value: string }>()
  const tabs = defContext(tabsKey)
</script>
<section [hidden]="value !== tabs.value"><slot /></section>

{{-- a page --}}
<tab-group value="npm">
  <tab-panel value="npm">npm i clarusjs</tab-panel>
  <tab-panel value="pnpm">pnpm add clarusjs</tab-panel>
</tab-group>
```
```tscl [JavaScript]
{{-- components/tab-group.tscl --}}
<script>
  import { tabsKey } from '../context.ts'
  /** @type {{ value: string }} */
  const { value } = defProps()
  provide(tabsKey, { value })
</script>
<div class="tabs"><slot /></div>

{{-- components/tab-panel.tscl: the key carries the type, so defContext() needs no JSDoc --}}
<script>
  import { tabsKey } from '../context.ts'
  /** @type {{ value: string }} */
  const { value } = defProps()
  const tabs = defContext(tabsKey)
</script>
<section [hidden]="value !== tabs.value"><slot /></section>

{{-- a page --}}
<tab-group value="npm">
  <tab-panel value="npm">npm i clarusjs</tab-panel>
  <tab-panel value="pnpm">pnpm add clarusjs</tab-panel>
</tab-group>
```
```tscl [Without a script]
{{-- components/tab-group.tscl: a string key --}}
@input value: string
<script>
  provide('tabs', { value })
</script>
<div class="tabs"><slot /></div>

{{-- components/tab-panel.tscl: @context reads it by name --}}
@context tabs: { value: string }
@input value: string
<section [hidden]="value !== tabs.value"><slot /></section>

{{-- a page --}}
<tab-group value="npm">
  <tab-panel value="npm">npm i clarusjs</tab-panel>
  <tab-panel value="pnpm">pnpm add clarusjs</tab-panel>
</tab-group>
```
:::

The server renders the panels with `hidden` already right: context is there while the page renders, not only once JavaScript runs. The panel's script only declares (an import, its props, its context), so it ships no JavaScript.

The key, from [`contextKey()`](/reference/runtime#contextkey), gives the provider and the readers one name and one type: providing a value of another type is a type error, and `defContext(tabsKey)` is typed `{ value: string }`.

## Providing

- **`provide(key, value)`** in a component's `<script>`. A later `provide` with the same key replaces the earlier one.
- **Nearest wins.** Inside a nested provider with the same key, its value is used; after it, the outer one is back.
- **The value is read when a child renders.** In an island, children it renders again in the browser see the current value, as with props.

## Reading

- **`defContext(key)`** in a component's script reads the value the nearest provider of `key` gave.
- **`defContext(key, () => fallback)`** uses the fallback outside any provider. Without one, rendering outside a provider is an error that names the component and the key.
- **Content passed through other components** still sees the context where it lands: a wrapper that places your content inside `<tab-group>` hands it the group's context.

### Without a script

A component without a script reads a context by its key's name with `@context`, and a provider can use a plain string as the key (the second tab at the top of this page):

- **`@context name: Type`** declares `name` for the template, typed for `clarusjs check`.
- **`@context name: Type = fallback`** uses the fallback outside any provider.

A string key lets the provider and the reader disagree about the value's type; a typed key doesn't.

`clarusjs check` warns (`context-provider`) where a page or layout uses a component that reads a context without a fallback, directly or through the components it renders, and no page, layout or component around that use calls `provide()` for the key: the render would fail there. A typed key is read to its name when it's a `contextKey('name')` constant in the script or in the project module it's imported from. It follows only what it can see: around a component from a package, or a provider whose key it can't read that way (a package's key, a re-export), it says nothing.

## In islands {since=0.20.0}

::: tip Renamed in 0.25
`defContext()` was `context()` until 0.25. The old name still works for one minor, with a warning; `clarusjs migrate` renames the calls.
:::

An island's context is written into the page's HTML, like its props, so islands read context only through a [typed key](#public-keys) made public for that: the key says the value may be in the page. Reading a context by name (`@context`) in an island is a build error that says how to fix it; a component without a script reads any context, since nothing of it reaches the browser.

- An island can provide (Tabs does), and read through a public key: it gets the value it was rendered with, sent with its props. That's a snapshot: if a providing island changes the value later in the browser, a reading island keeps the one it started with. So the value must be one the page can carry (no functions).
- A component without a script that an island re-renders in the browser (inside its `@if` or `@for`) sees the context at its place: what the island provides, the context the island itself reads, and what islands holding it provide (items of a list placed inside a menu read the menu's context).

Here the demo adds items and a Settings entry in the browser, inside the menu island's slot. Each one reads the menu's label from context:

<<< @/src/components/context-list-demo.tscl [context-list-demo.tscl]

<contextListDemo />

::: warning Public means in the page
Make a key public only for values anyone may see in the page source: a theme, a locale, which tab is open. Not a session, a whole user record, or secrets from a `<script server>`: provide those through a key that isn't public, and read them in components without a script.
:::

## Public keys {since=0.20.0}

A key is private unless it says otherwise. Make it public, for islands to read, when the value may be in the page:

```ts [src/context.ts]
import { contextKey } from 'clarusjs/runtime'
export const themeKey = contextKey<'light' | 'dark'>('theme', { public: true }) // islands may read it
export const sessionKey = contextKey<Session>('session') // not islands: components that ship no JavaScript
```

```tscl
<script lang="ts">
  import { themeKey } from '../context.ts'
  provide(themeKey, 'dark')              // a value of another type is a type error
</script>
```

In an island, read it with [`defContext()`](/reference/runtime#defcontext):

```tscl
<script lang="ts">
  import { themeKey } from '../context.ts'
  const theme = defContext(themeKey, () => 'light')   // typed 'light' | 'dark'
</script>
```

Without a fallback, reading a context no component around provides is an error that names it. Reading through a key that isn't public is a type error in `clarusjs check` and your editor, and the island refuses to render.

## Updating context {since=0.20.0}

The component that provides a value owns it. Readers never assign to a context; how an update reaches them depends on where they are.

- **Inside the providing island:** keep the value in state and provide it. `provide(themeKey, theme)` hands children a getter, not a copy, so what the island renders reads the value as it is now.

  ```tscl
  <script lang="ts">
    import { themeKey } from '../context-keys.ts'
    let theme = state<'light' | 'dark'>('light')
    provide(themeKey, theme)
  </script>
  <div>
    <button (click)="theme = theme === 'light' ? 'dark' : 'light'">Toggle</button>
    <themed-note />
  </div>
  ```

- **A reader that wants a change asks for it** with an event, and the provider sets its state: `emit('pick', 'dark')` in the reader, `(pick)="theme = $event"` on it in the provider. A setter in the context won't do for islands: their context is sent in the page as a snapshot, and a function can't be.
- **Server-only values** (a session, anything secret) are provided from a `<script server>`: it runs on the server only, so the value is never in the browser's code. A value in an island's `<script>` ships with the island, whatever its key.
- **Islands elsewhere on the page that must stay in sync** as things change in the browser: use a [store](/guide/stores) (a module's `state()`, read with `shared()`), not context. An island reading context keeps the value it was rendered with.

The [component API recipes](/guide/component-api-recipes#updating-context-the-provider-owns-it) have the whole example, live.

Context is passed with each render, never stored globally, so it works the same for pages that wait on data and on any server runtime.
