# @clarusjs/ui

Thin, accessible styles for the parts in [`@clarusjs/ui-primitives`](https://clarusjs.com/guide/ui-primitives#parts):
one stylesheet over their `data-part` names and state attributes, light and dark.

For components you copy and own (cards, tables, charts, date pickers, blocks…), in plain CSS or Tailwind, see
[ui.clarusjs.com](https://ui.clarusjs.com).

```sh
pnpm add @clarusjs/ui @clarusjs/ui-primitives
```

```css
@import '@clarusjs/ui/ui.css';
```

- **Change the look with tokens:** `--ui-bg`, `--ui-fg`, `--ui-muted`, `--ui-border`, `--ui-input`, `--ui-accent`,
  `--ui-accent-fg`, `--ui-danger`, `--ui-shadow`, `--ui-radius`, `--ui-font`, on `:root` or any element around the
  parts. Dark values follow `prefers-color-scheme`, or `data-theme="dark"` / `"light"` on the root element or on any
  region.
- **One accent, the rest derived:** cards and sidebars sit on `--ui-raised`, popovers on
  `--ui-overlay` (the background in light; in dark one and two steps lighter, so floating surfaces stand apart), `--ui-subtle` (the
  secondary and muted fill, and hovers) mixes 6% of the text into it, and the accent brings
  its focus ring (`--ui-ring`), hover (`--ui-accent-hover`) and soft tint (`--ui-accent-soft`, by `color-mix()`). They
  recompute wherever a theme can change: the root, a `[data-theme]` region, or any element you mark `data-ui-theme`
  (`<div data-ui-theme style="--ui-accent: #c2185b">`). Set any of them yourself to override it.
- **One spacing scale:** every padding, margin and gap is a step of `--ui-space` (4px): `--ui-space-1` to
  `--ui-space-12`, declared beside it. Set `--ui-space: 3px` for a compact look or `5px` for a roomy one; where you set
  it below `:root`, declare the steps there too (`--ui-space-4: calc(var(--ui-space) * 4)`…), as they're computed
  where they're declared.
- **Type from a rem base:** `--ui-font-size` is `0.875rem` (14px at the browser's default, and it follows the
  reader's setting). `--ui-text-lg`, `-xl` and `-2xl` step up by `--ui-type-ratio` (1.2); `--ui-text-sm` and `-xs` are
  a sixteenth and an eighth of a rem smaller. Line heights `--ui-leading-tight` / `-normal` and weights
  `--ui-weight-regular` / `-medium` / `-semibold` / `-bold` (400 to 700) sit beside them.
- **Scales beside it:** radii `--ui-radius-sm` / `-md` / `-lg` / `-full` (from `--ui-radius`), motion
  `--ui-duration-fast` / `-normal` and `--ui-ease-standard` / `-enter`, layers `--ui-z-overlay` / `--ui-z-toast`, and
  the focus ring's `--ui-focus-width` / `--ui-focus-offset`. Like the spacing steps, the radii are computed where
  they're declared.
- **Your CSS always wins:** every selector is in `:where()`, so it weighs nothing: a part, its state attributes
  (`[aria-selected]`, `[data-highlighted]`…) and the elements inside it alike. Only a pseudo-class (`:hover`,
  `:focus-visible`, `:disabled`…) or pseudo-element (`::after`) adds its own weight, so a state such as the focus ring
  keeps winning over a part's resting look.
- **Accessible defaults:** a visible focus ring on every part, an invalid field marked by its border (not colour
  alone), and no transitions with reduced motion.
- **Motion with CSS only:** dialogs, popovers, menus and tooltips fade and scale in and out, sheets slide both ways,
  and accordions open to their height; no JavaScript, and none of it with reduced motion.

Styled modal dialogs and sheets prevent background page scrolling while open. Their own content remains scrollable.

The component gallery, styled and live: https://ui.clarusjs.com/components. The parts it styles: https://clarusjs.com/guide/ui-primitives
