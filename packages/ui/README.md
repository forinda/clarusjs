<p align="center">
  <img src="https://raw.githubusercontent.com/forinda/clarusjs/main/docs/assets/logo.svg" width="96" height="96" alt="clarusjs logo">
</p>

<h1 align="center">@clarusjs/ui</h1>

<p align="center"><strong>Thin, accessible styles for clarusjs parts. One stylesheet, light and dark.</strong></p>

<p align="center"><a href="https://ui.clarusjs.com/components">Components</a> · <a href="https://clarusjs.com/guide/ui-primitives">Parts reference</a> · <a href="https://clarusjs.com">clarusjs</a></p>

<p align="center"><a href="https://www.npmjs.com/package/@clarusjs/ui"><img src="https://img.shields.io/npm/v/%40clarusjs%2Fui" alt="@clarusjs/ui version on npm"></a> <a href="https://www.npmjs.com/package/@clarusjs/ui"><img src="https://img.shields.io/npm/dm/%40clarusjs%2Fui?label=downloads%2Fmonth" alt="@clarusjs/ui monthly downloads on npm"></a> <img src="https://img.shields.io/npm/l/%40clarusjs%2Fui" alt="License: MIT"></p>

Thin, accessible styles for the parts in [@clarusjs/ui-primitives](https://clarusjs.com/guide/ui-primitives#parts).

It's one stylesheet. It styles each part by its `data-part` name and its state attributes, in light and dark.

Looking for components you copy and own (cards, tables, charts, date pickers, whole blocks), in plain CSS or Tailwind?
They're on [ui.clarusjs.com](https://ui.clarusjs.com).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/forinda/clarusjs/main/docs/assets/readme/ui-components-dark.png">
    <img src="https://raw.githubusercontent.com/forinda/clarusjs/main/docs/assets/readme/ui-components-light.png" width="820" alt="The component gallery on ui.clarusjs.com: toasts, a chart, an OTP input, switches, a calendar">
  </picture>
</p>

## Install

```sh
pnpm add @clarusjs/ui @clarusjs/ui-primitives
```

Then import the stylesheet once, in your app's CSS:

```css
@import '@clarusjs/ui/ui.css';
```

That's all. Every part from `@clarusjs/ui-primitives` on the page is now styled.

## Change the look

Everything is driven by CSS custom properties (tokens). Set them on `:root` for the whole site, or on any element to
restyle just the parts inside it.

```css
:root {
  --ui-accent: #c2185b;
  --ui-radius: 12px;
  --ui-font: 'Inter', system-ui, sans-serif;
}
/* Dark mode sets its own accent (and background): set yours for it too, with the same selectors */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) { --ui-accent: #f06292; }
}
:root[data-theme='dark'] { --ui-accent: #f06292; }
```

### Colours

| Token | What it colours | Light default |
|---|---|---|
| `--ui-bg` | the page background | `#ffffff` |
| `--ui-fg` | text | `#112323` |
| `--ui-muted` | secondary text | `#576869` |
| `--ui-border` | borders and dividers | `#c6d3d3` |
| `--ui-input` | form field borders | `#869595` |
| `--ui-accent` | buttons, links, selection, the focus ring | `#0b6e70` |
| `--ui-accent-fg` | text on the accent | `#ffffff` |
| `--ui-danger` | errors and destructive actions | `#b42318` |
| `--ui-shadow` | the shadow under floating surfaces | `0 8px 24px rgb(0 0 0 / 0.14)` |

`--ui-success`, `--ui-warning` and `--ui-info` (each with an `-fg` for text on it) colour status messages and badges.
`--ui-chart-1` to `--ui-chart-5` are the chart series colours.

### Colours worked out for you

Set the accent and the background; the tokens below follow from them, except the two fixed ones. Set any of them yourself to override it.

| Token | What it is | Worked out from |
|---|---|---|
| `--ui-raised` | cards and sidebars | not worked out: a fixed colour per theme (white in light, one step lighter than the background in dark); set it with the background |
| `--ui-overlay` | popovers, menus, dialogs | not worked out: a fixed colour per theme (white in light, two steps lighter than the background in dark); set it with the background |
| `--ui-subtle` | secondary fills and hovers | 6% of the text mixed into `--ui-raised` |
| `--ui-ring` | the focus ring | `--ui-accent` |
| `--ui-accent-hover` | the accent on hover | the accent, a little darker (lighter in dark) |
| `--ui-accent-soft` | a soft accent tint | 12% of the accent over the background |

They're recomputed wherever a theme can change:

- the root element;
- a `[data-theme]` region (see below);
- any element you mark `data-ui-theme`, for a one-off accent:

```html
<div data-ui-theme style="--ui-accent: #c2185b">…</div>
```

### Dark mode

Dark values follow the reader's system setting (`prefers-color-scheme`) by default.

To force a mode, put `data-theme` on the root element or on any region, for a dark sidebar or a light preview:

```html
<html data-theme="dark">
<aside data-theme="dark">…</aside>
<section data-theme="light">…</section>
```

### Spacing

Every padding, margin and gap is a step of one base unit.

| Token | Default |
|---|---|
| `--ui-space` | `4px` |
| `--ui-space-1` … `--ui-space-6`, `--ui-space-8`, `--ui-space-10`, `--ui-space-12` | that many times `--ui-space` (there's no 7, 9 or 11) |

For a compact look use `--ui-space: 3px`, for a roomy one `5px`.

The steps are computed where they're declared. If you change `--ui-space` below `:root`, declare the steps you use there
too:

```css
.compact {
  --ui-space: 3px;
  --ui-space-2: calc(var(--ui-space) * 2);
  --ui-space-4: calc(var(--ui-space) * 4);
}
```

### Type

| Token | Default |
|---|---|
| `--ui-font` | `system-ui, sans-serif` |
| `--ui-font-mono` | `ui-monospace, monospace` |
| `--ui-font-size` | `0.875rem` (14px at the browser's default, and it follows the reader's setting) |
| `--ui-type-ratio` | `1.2` |
| `--ui-display-ratio` | `var(--ui-type-ratio)`: raise it (`1.333`) for a marketing page's display steps alone |

Sizes step from `--ui-font-size`:

- **Larger:** `--ui-text-lg`, `--ui-text-xl` and `--ui-text-2xl`, each one `--ui-type-ratio` bigger than the last.
- **Display:** `--ui-text-3xl` and `--ui-text-4xl`, each one `--ui-display-ratio` bigger, for page titles and heroes.
- **Smaller:** `--ui-text-sm` is a sixteenth of a rem smaller, `--ui-text-xs` an eighth.

Letter-spacing tightens as text grows: `--ui-tracking-normal` (-0.01em) for headings, `--ui-tracking-tight` (-0.02em)
for display sizes; body text keeps the font's own. Line heights are `--ui-leading-tight` (1.25) and `--ui-leading-normal` (1.5). Weights are `--ui-weight-regular`,
`-medium`, `-semibold` and `-bold` (400 to 700).

### Shape, motion and layers

| Token | Default |
|---|---|
| `--ui-radius` | `8px` |
| `--ui-radius-sm` / `-md` / `-lg` | half, one and one and a half `--ui-radius` |
| `--ui-radius-full` | `999px` (pills and circles) |
| `--ui-duration-fast` / `-normal` | `150ms` / `200ms` |
| `--ui-ease-standard` / `-enter` | the easing curves for moving and entering |
| `--ui-z-overlay` / `--ui-z-toast` | `50` / `60` |
| `--ui-focus-width` / `--ui-focus-offset` | `2px` / `2px` |

Like the spacing steps, the radii are computed where they're declared.

## Your CSS always wins

Every selector in `ui.css` is wrapped in `:where()`, so it has no specificity. That covers a part, its state attributes
(`[aria-selected]`, `[data-highlighted]`…) and the elements inside it.

Any rule you write wins, without `!important`:

```css
[data-part="dialog"] {
  border-radius: 16px;
}
```

Only a pseudo-class (`:hover`, `:focus-visible`, `:disabled`…) or a pseudo-element (`::after`) adds weight of its own.
That's deliberate: a state such as the focus ring keeps winning over a part's resting look.

## Built in

- **Accessible defaults.** A visible focus ring on every part. An invalid field is marked by its border, not by colour
  alone. No transitions for readers who ask for reduced motion.
- **Motion with CSS only.** Dialogs, popovers, menus and tooltips fade and scale in and out. Sheets slide both ways.
  Accordions open to their height. No JavaScript, and none of it with reduced motion.
- **Scroll lock.** A modal dialog or sheet stops the page behind it from scrolling while it's open. Its own content
  still scrolls.

## Links

- The component gallery, styled and live: https://ui.clarusjs.com/components
- The parts it styles: https://clarusjs.com/guide/ui-primitives

## Versioning

This package is at 0.x on purpose, outside clarusjs's 1.0 promise: a minor version may change or remove an export, and its release notes say so. See [Stability](https://clarusjs.com/guide/stability#other-packages).
