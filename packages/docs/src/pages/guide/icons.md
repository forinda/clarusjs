---
title: Icons
group: "Templates"
order: 13
description: 'Built-in icons in clarusjs templates: <icon name="set:name" /> renders an inline SVG at build time from any Iconify set you install, with no JavaScript.'
badge: "New"
---

# Icons

`<icon>` is built in: no import, no plugin, no runtime. It renders an inline `<svg>` when your site builds, from any [Iconify](https://icon-sets.iconify.design/) icon set you install, so an icon costs a little HTML and no JavaScript.

## Install a set

Each Iconify set is a package. Install the ones you use as dev dependencies:

```sh
pnpm add -D @iconify-json/lucide
```

There are over 200 sets (`lucide`, `mdi`, `tabler`, `ph`, `simple-icons`…). Only the icons you use reach your pages.

## Use it

Name an icon as `set:name`:

```tscl
<button type="button"><icon name="lucide:rocket" /> Launch</button>
```

<p class="icon-demo"><icon name="lucide:rocket" /> Launch <icon name="lucide:sparkles" /> <icon name="lucide:feather" /></p>

That compiles to plain HTML:

```html
<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" data-icon="lucide:rocket" aria-hidden="true">…</svg>
```

- **Size:** 1em high, with the width in proportion, so an icon matches the text around it. Set `width` or `height` to change it, or `font-size` on a parent.
- **Colour:** most sets draw with `currentColor`, so an icon takes the colour of its text.
- **Attributes:** `class`, `style`, `data-*` and bound attributes pass through to the `<svg>`, as on any element.
- **Which icon it is** {since=0.46.0}: `data-icon` names it, to style or test by: `svg[data-icon]` for every icon, `[data-icon="lucide:rocket"]` for one. Write your own `data-icon` to replace it.
- **Aliases:** a set's other names for an icon work as the icon does.
- **Flipped and rotated aliases** {since=0.46.0}. An alias that flips or rotates its icon is drawn with the transform, as Iconify draws it.

## Accessibility

An icon next to text is decoration: it gets `aria-hidden="true"`. An icon on its own needs a name, so give it an `aria-label` (or `aria-labelledby`), and it becomes an image instead. A `title` attribute doesn't name an SVG, so it isn't enough:

```tscl
<button type="button"><icon name="lucide:x" aria-label="Close" /></button>
```

## Names are chosen at build time

The icon is drawn when the site builds, so its name is written as is, or [picked from a map](#picking-from-a-map). To switch between two icons, use `@if`:

```tscl
@if (open) {
  <icon name="lucide:chevron-down" />
} @else {
  <icon name="lucide:chevron-right" />
}
```

Inside an island's `@if` or `@for`, the icon's markup is part of the island's JavaScript, like any other markup there.

### Picking from a map {since=0.32.0}

When the data names the icon (a nav item's `icon: 'overview'`), give `<icon>` a `[map]` from your values to icons and bind `[name]` to one of its keys:

<icon-map-demo />

The demo's map is a `const` in its `<script>`; in a list, the item names the key:

```tscl
@for (item of nav; track item.href) {
  <a [href]="item.href">
    <icon [name]="item.icon" [map]="{ overview: 'lucide:layout-dashboard', vendors: 'lucide:users' }" />
    {{ item.label }}
  </a>
}
```

- **It's the `@if` you'd write:** one branch per icon in the map, each drawn at build time, so a typo in the map is a build error. A key that isn't in the map draws nothing.
- **The map** is an object literal on the tag, a top-level `const` of the component's own `<script>` (`as const` is fine), or an `export const` [imported from a module](#a-map-several-components-share). Its values are `'set:name'` strings. It's read when the site builds, so it doesn't make a component an island: one without state still ships no JavaScript {since=0.45.0}.
- **Without state, it stays HTML:** this status badge takes its key as a prop, so it ships no JavaScript.

  ```tscl
  <script lang="ts">
    const { status } = defProps<{ status: 'ok' | 'warn' | 'down' }>()
    const STATUS = { ok: 'lucide:circle-check', warn: 'lucide:triangle-alert', down: 'lucide:circle-x' } as const
  </script>
  <span><icon [name]="status" [map]="STATUS" /> {{ status }}</span>
  ```

  <p><icon-map-static status="ok" /><icon-map-static status="warn" /><icon-map-static status="down" /></p>
- **`clarusjs check` types `[name]`** against the map's keys: a value that may not be one is an error at `[name]`. Give a state its keys' type, `state<'overview' | 'vendors'>('overview')`.
- **In an island,** only the map's icons ride in its JavaScript.

### A map several components share {since=0.45.0}

Put the map in a module and import it where it's used, from a `<script>` or with `@import`:

```ts
// src/status-icons.ts
export const STATUS = { ok: 'lucide:circle-check', warn: 'lucide:triangle-alert', down: 'lucide:circle-x' } as const
```

```tscl
@import { STATUS } from '~/status-icons'
@input status: keyof typeof STATUS
<span><icon [name]="status" [map]="STATUS" /> {{ status }}</span>
```

<p><icon-map-shared status="ok" /><icon-map-shared status="warn" /><icon-map-shared status="down" /></p>

- **The module's text is read, not run:** the map is an `export const` of an object literal (`as const` and `satisfies` are fine), resolved as your other imports are (`~/`, tsconfig `paths`, a package). One worked out at run time can't be read: it's an error at the tag.
- **Edit the map** and the dev server draws the new icons; `clarusjs check` and the editor read it too.

## In your editor

With the [editor support](/guide/editor), `name="…"` completes the sets you installed, then their icons, and hovering a name shows the icon. A typo is an error at its line and column, in the editor, in `clarusjs check` and in the build, with the closest names:

```console
src/pages/index.tscl:4:3 error no icon 'rokcet' in lucide (did you mean 'rocket'?)
```

A set that isn't installed says what to install. Install it, save, and the dev server finds it without a restart.

## Your own `icon` component

A component you import as `icon` takes the tag over: `@import icon from '../components/icon.tscl'` and `<icon>` is yours.
