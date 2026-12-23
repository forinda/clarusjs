---
title: "Toggle"
group: "Form"
order: 38
description: "A button that is on or off, alone or in a group with one Tab stop."
---

# Toggle

<p class="td-lead">A button that is on or off, alone or in a group with one Tab stop.</p>

<div class="demo-frame"><toggleDemo /></div>

## When to use

<whenToUse name="toggle" />

## Usage

The parts come from `@clarusjs/ui-primitives`; the look is `toggle.css`, imported once.

<<< ../../registry/toggle-demo.tscl

## Examples

### With icons

Icons alone, each named with `aria-label`: several on (Text style) or one (Alignment).

<div class="demo-frame"><toggleIconsDemo /></div>

<<< ../../registry/toggle-icons-demo.tscl

### Segmented control

`data-variant="segmented"` on a single-choice group: the items sit in one track and the chosen one is raised on it, for a few views or modes (Day, Week, Month).

<div class="demo-frame"><toggleSegmentedDemo /></div>

<<< ../../registry/toggle-segmented-demo.tscl

### Sizes

`data-size` around them, as for every control.

<div class="demo-frame"><toggleSizesDemo /></div>

<<< ../../registry/toggle-sizes-demo.tscl

## API

<componentApi name="toggle" />

## Keyboard

<keyTable name="toggle" />

## Source

Copy it into `src/components/ui/` as `toggle.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `toggle.tw.css`, imported where Tailwind runs.

<sourceFlavor name="toggle">

<<< ../../registry/toggle.css

<<< ../../registry/toggle.tw.css

</sourceFlavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `toggle`, `toggle-item`, `toggle-group`; `data-variant="segmented"` on the group makes it a segmented control.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="toggle" />
