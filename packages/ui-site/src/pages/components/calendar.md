---
title: "Calendar"
group: "Form"
order: 15
description: "A month to pick a day or a range from, by pointer or keyboard, within limits, in your locale."
---

# Calendar

<p class="td-lead">A month to pick a day or a range from, by pointer or keyboard, within limits, in your locale.</p>

<div class="demo-frame"><calendar-demo /></div>

## When to use

<when-to-use name="calendar" />

## Usage

Bind the day with `[(value)]`, as `'YYYY-MM-DD'`: dates are plain strings, so no time zone shifts a day. The header: single arrows move a month, double arrows a year, and the month and year lists jump straight to one (the years within `min` and `max`). The keyboard: the arrow keys move a day or a week, PageUp and PageDown a month (with Shift, a year), Home and End the week's first and last day (right to left, ← and → swap), Enter or Space picks; the keys are `calendarGrid` from `@clarusjs/ui-primitives/calendar-grid.js`. Today is marked once the page is live. `locale` names the months and days (`en-US` unless you say), `firstDay` starts the week (0 Sunday … 6 Saturday).

<<< ../../registry/calendar-demo.tscl

## Examples

### A range

`[range]="true"`: the first pick is the start (`[(value)]`), the second the end (`[(end)]`), in either order; the days between are marked.

<div class="demo-frame"><calendar-range-demo /></div>

<<< ../../registry/calendar-range-demo.tscl

### Limits

`min` and `max`, and `disabled` (a list of other days off, `'YYYY-MM-DD'`): those days stay reachable by keyboard, say they're unavailable, and can't be picked.

<div class="demo-frame"><calendar-limits-demo /></div>

<<< ../../registry/calendar-limits-demo.tscl

### Your own icons

The `prev-year`, `prev`, `next` and `next-year` slots take icons of yours; a filled one replaces its chevron (the default sits in `calendar-icon`, hidden once something follows it).

<div class="demo-frame"><calendar-icons-demo /></div>

<<< ../../registry/calendar-icons-demo.tscl

## API

<component-api name="calendar" />

## Keyboard

<key-table name="calendar" />

## Source

Copy both files into `src/components/ui/`: `calendar.tscl` (in plain CSS, or in Tailwind classes: switch below; the Tailwind version needs `tailwind.css`), and `calendar-dates.ts` beside it.

<source-flavor name="calendar">

<<< ../../registry/calendar.tscl

<<< ../../registry/calendar.tw.tscl

</source-flavor>

<<< ../../registry/calendar-dates.ts

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `calendar`, `calendar-head`, `calendar-title`, `calendar-prev`, `calendar-next`, `calendar-prev-year`, `calendar-next-year`, `calendar-icon` (a button's default chevron), `calendar-month`, `calendar-year`, `calendar-grid` and `calendar-day`; state attributes `data-range` on the root, and on a day `aria-pressed` (picked), `aria-current="date"` (today), `aria-disabled` (outside the limits, or in `disabled`), `data-outside` (another month), `data-between` (inside a range) and `data-date` (its day, `YYYY-MM-DD`, which the keys focus by).
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="calendar" />
