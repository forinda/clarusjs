---
title: "Time field"
group: "Form"
order: 28
description: "A time typed in segments, hour, minute and AM/PM where the locale uses them, each one a spinbutton."
---

# Time field

<p class="td-lead">A time typed in segments, hour, minute and AM/PM where the locale uses them, each one a spinbutton.</p>

<div class="demo-frame"><time-field-demo /></div>

## When to use

<when-to-use name="time-field" />

## Usage

The part comes from `@clarusjs/ui-primitives`; the look is `time-field.css`, imported once. It's the [date field](/components/date-field)'s behaviour for times: hour and minute (and second, with `[seconds]`), plus AM/PM where the `locale` uses a 12-hour clock (`'en-US'`), not where it doesn't (`'en-GB'`, `'de-DE'`). On AM/PM, ↑ and ↓ switch it and `a` or `p` set it.

Bind `[(value)]`: always 24-hour, `'HH:MM'` (`'HH:MM:SS'` with seconds) once every segment is filled, `''` until then; `name` sends it with a form.

<<< ../../registry/time-field-demo.tscl

## Keyboard

<key-table name="time-field" />

## Examples

### Opening hours

Opens and closes, and how long that is; a closing time before the opening one says so instead.

<div class="demo-frame"><time-field-hours-demo /></div>

<<< ../../registry/time-field-hours-demo.tscl

### Across time zones

A call's start in Nairobi, and the same moment in London and New York. The offsets are January's; a real app would use `Intl.DateTimeFormat` with each time zone.

<div class="demo-frame"><time-field-zones-demo /></div>

<<< ../../registry/time-field-zones-demo.tscl

## API

<component-api name="time-field" />

## Source

Copy it into `src/components/ui/` as `time-field.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `time-field.tw.css`, imported where Tailwind runs.

<source-flavor name="time-field">

<<< ../../registry/time-field.css

<<< ../../registry/time-field.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `time-field`, `label`, `segments`, `segment` and `literal` (as the date field's, `date-field`), and the field rules it shares: `field`, `select`, `control`, `description`, `error`, `option`. Each segment has `data-segment` (its kind) and `data-placeholder` while empty; the root has `data-filled` and `data-disabled`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="time-field" />
