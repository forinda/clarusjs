---
title: "Range slider"
group: "Form"
order: 29
description: "One thumb or two for a range: native range inputs, kept apart, with a readout, marks and a formatted value."
---

# Range slider

<p class="td-lead">One thumb or two for a range: native range inputs, kept apart, with a readout, marks and a formatted value.</p>

<div class="demo-frame"><range-slider-demo /></div>

## When to use

<when-to-use name="range-slider" />

## Usage

The part, `slider.tscl`, comes from `@clarusjs/ui-primitives`; the look is `range-slider.css`, imported once. Each thumb is the browser's own `<input type="range">`, so the keys, dragging, what screen readers hear and the form value work before any JavaScript. Bind `[(value)]` for one thumb, or `[(range)]` (`[low, high]`) for two: the island keeps them `gap` apart and never crossed, and a press on the track between them moves the nearer one there. `readout` shows the value beside the label, `marks` writes values under the track, and `[format]` (`Intl.NumberFormat` options, with `[locale]`) writes all of them and each thumb's `aria-valuetext`. `(change)` sends the value, or the pair, when a thumb is let go of. A range's two values go to the form under the same `name`.

For a plain styled range input with no JavaScript, see [Slider](/components/slider).

<<< ../../registry/range-slider-demo.tscl

## Keyboard

<key-table name="range-slider" />

## Examples

### Price filter

Two thumbs, kept €20 apart (`[gap]`), narrow the hotels listed. `[thumbLabels]` names each thumb for screen readers.

<div class="demo-frame"><range-slider-filter-demo /></div>

<<< ../../registry/range-slider-filter-demo.tscl

### Reading settings

Text size and line spacing, each applied to the passage as the thumb moves. `[marks]` shows the sizes to aim for.

<div class="demo-frame"><range-slider-reading-demo /></div>

<<< ../../registry/range-slider-reading-demo.tscl

## API

<component-api name="range-slider" />

## Source

Copy it into `src/components/ui/` as `range-slider.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `range-slider.tw.css`, imported where Tailwind runs.

<source-flavor name="range-slider">

<<< ../../registry/range-slider.css

<<< ../../registry/range-slider.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `slider-root`, `label`, `slider-value`, `slider-track`, `slider-range`, `slider-thumb`, `slider-marks` and `slider-mark`, and the field rules it shares: `field`, `select`, `control`, `description`, `error`, `option`. The root has `data-range` (two thumbs), `data-disabled` and `data-dragging`, and `--ui-slider-lo` / `--ui-slider-hi` (the fill's ends, as percentages); a mark has `--ui-slider-mark`, and `data-active` inside the range. `--ui-slider-thumb` sets the thumb's size.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="range-slider" />
