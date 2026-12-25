---
title: "Slider"
group: "Components"
order: 14
description: "One thumb or two for a range, on native range inputs: the keys, dragging and the form value are the browser's."
---

# Slider

<p class="td-lead">A value or a range picked on a track. Each thumb is a native <code>&lt;input type="range"&gt;</code>, so the keys, dragging, the form value and the ARIA work before any JavaScript.</p>

**Styled:** [Slider on ui.clarusjs.com](https://ui.clarusjs.com/components/slider), ready to copy, in plain CSS or Tailwind.

<part-slider />

```tscl
@import uiSlider from '@clarusjs/ui-primitives/slider.tscl'

<ui-slider id="volume" label="Volume" [(value)]="volume" readout />
<ui-slider id="price" label="Price" [min]="0" [max]="500" [step]="10" [gap]="20" [(range)]="price" readout [format]="{ style: 'currency', currency: 'EUR' }" [marks]="[0, 250, 500]" name="price" />
```

- **`[(value)]`** binds one thumb; **`[(range)]`** binds two (`[lo, hi]`), kept **`gap`** apart and never crossed. A press on the track between them moves the nearer one.
- **`min`**, **`max`**, **`step`**, **`name`** (a range sends two values under it) and **`disabled`**, as on a range input. **`readout`** shows the value beside the label; **`marks`** are values labelled under the track.
- **`format`** takes `Intl.NumberFormat` options (with **`locale`**): the readout, the marks and each thumb's `aria-valuetext` are written with them. **`thumbLabels`** names a range's thumbs for screen readers.
- **`(change)`** sends the value, or the pair, when a thumb is let go of and on each key.
- **Keyboard:** the browser's: ← → (or ↑ ↓) by a step, PageUp and PageDown by more, Home and End to the ends.
- **Styling:** `--ui-slider-lo` and `--ui-slider-hi` (percentages) on the root, for the fill between the thumbs.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
