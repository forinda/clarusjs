---
title: "Time field"
group: "Form"
order: 28
description: "A time typed in segments, hour, minute and AM/PM where the locale uses them, each one a spinbutton."
---

# Time field

<p class="td-lead">A time typed in segments, hour, minute and AM/PM where the locale uses them, each one a spinbutton.</p>

<timeFieldDemo />

## Usage

The part comes from `@clarusjs/ui-primitives`; the look is `time-field.css`, imported once. It's the [date field](/components/date-field)'s behaviour for times: hour and minute (and second, with `[seconds]`), plus AM/PM where the `locale` uses a 12-hour clock (`'en-US'`), not where it doesn't (`'en-GB'`, `'de-DE'`). On AM/PM, ↑ and ↓ switch it and `a` or `p` set it.

Bind `[(value)]`: always 24-hour, `'HH:MM'` (`'HH:MM:SS'` with seconds) once every segment is filled, `''` until then; `name` sends it with a form.

<<< ../../registry/time-field-demo.tscl

## Keyboard

| Key | Does |
|---|---|
| ↑ / ↓ | the segment one up or down, wrapping at its ends |
| PageUp / PageDown | ten up or down |
| Home / End | the segment's first or last value |
| digits | fill the segment; focus moves on once it's full |
| Backspace / Delete | take back a digit / empty the segment |
| ← / → or Tab | the previous or next segment |
| `a` / `p` | AM or PM, on that segment |

## API

<componentApi name="time-field" />

## Source

Copy it into `src/components/ui/` as `time-field.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `time-field.tw.css`, imported where Tailwind runs.

<sourceFlavor name="time-field">

<<< ../../registry/time-field.css

<<< ../../registry/time-field.tw.css

</sourceFlavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `time-field`, `label`, `segments`, `segment` and `literal` (as the date field's, `date-field`), and the field rules it shares: `field`, `select`, `control`, `description`, `error`, `option`. Each segment has `data-segment` (its kind) and `data-placeholder` while empty; the root has `data-filled` and `data-disabled`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="time-field" />
