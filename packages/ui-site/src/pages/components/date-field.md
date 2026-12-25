---
title: "Date field"
group: "Form"
order: 27
description: "A date typed in segments, month, day and year in the locale's order, each one a spinbutton."
---

# Date field

<p class="td-lead">A date typed in segments, month, day and year in the locale's order, each one a spinbutton.</p>

<div class="demo-frame"><date-field-demo /></div>

## When to use

<when-to-use name="date-field" />

## Usage

The part comes from `@clarusjs/ui-primitives`; the look is `date-field.css`, imported once. Each segment is a `spinbutton` (WAI-ARIA), in a `group` named by the label; the segments' order and separators come from `locale` (`'en-US'` unless given: fixed, so the server and the browser write the same field). Typing fills a segment and moves on, so `3` in the month goes straight to the day, while `1` waits for a second digit.

Bind `[(value)]`: `'YYYY-MM-DD'` once every segment is filled, `''` until then. The day keeps within its month (31 January, then February: the 28th, or the 29th in a leap year). `name` sends the value with a form; a date before `min` or after `max` sets `data-invalid`. For picking from a calendar, pair it with the [date picker](/components/date-picker).

<<< ../../registry/date-field-demo.tscl

## Keyboard

<key-table name="date-field" />

## Examples

### A stay

Check-out can't be before the day after check-in: its `[min]` follows the check-in date. The nights and the price follow both.

<div class="demo-frame"><date-field-stay-demo /></div>

<<< ../../registry/date-field-stay-demo.tscl

### Due date

A task list's wording for the date: due today, due in so many days, or overdue, in the danger colour. "Today" is fixed to 10 March 2026 here, so the example reads the same every day.

<div class="demo-frame"><date-field-due-demo /></div>

<<< ../../registry/date-field-due-demo.tscl

## API

<component-api name="date-field" />

## Source

Copy it into `src/components/ui/` as `date-field.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `date-field.tw.css`, imported where Tailwind runs.

<source-flavor name="date-field">

<<< ../../registry/date-field.css

<<< ../../registry/date-field.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `date-field`, `label`, `segments`, `segment` and `literal` (as the time field's, `time-field`), and the field rules it shares: `field`, `select`, `control`, `description`, `error`, `option`. Each segment has `data-segment` (its kind) and `data-placeholder` while empty; the root has `data-filled`, `data-invalid` and `data-disabled`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="date-field" />
