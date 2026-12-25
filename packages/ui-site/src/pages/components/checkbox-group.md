---
title: "Checkbox group"
group: "Form"
order: 6
description: "Several checkboxes as one value, a list of the checked ones, with an optional box for all of them."
---

# Checkbox group

<p class="td-lead">Several checkboxes as one value, a list of the checked ones, with an optional box for all of them.</p>

<div class="demo-frame"><checkbox-group-demo /></div>

## When to use

<when-to-use name="checkbox-group" />

## Usage

The parts come from `@clarusjs/ui-primitives`; the look is `checkbox-group.css`, imported once. The boxes are native checkboxes in a `<fieldset>` with its `<legend>`: Tab reaches each one and Space toggles it, as the browser does, and with a `name` a form sends every checked one under it. The group is a small island; each `<checkbox-item>` has no script and reads the group's name and value from context, so the server writes which are checked.

Bind the checked values with `[(value)]`, a string array. `(change)` comes first with the new array (`$info.reason` is `'toggle'` or `'all'`), and `$info.cancel()` keeps the current one.

**The "all" box:** `all` is its label and `[allValues]` the values it checks; leave disabled items out of it. It's checked when every one of those is, and mixed when some are: the checkbox's native indeterminate state, which screen readers announce as "mixed", with `data-indeterminate` on its label for styling. Without JavaScript it shows checked or not, and can't be mixed.

<<< ../../registry/checkbox-group-demo.tscl

## Examples

### Notification settings

The channels to hear on, with Every channel ticking them all. Save is enabled only once something changed, and the line beside it says what is saved.

<div class="demo-frame"><checkbox-group-notify-demo /></div>

<<< ../../registry/checkbox-group-notify-demo.tscl

### Access

Edit includes View, so while Edit is ticked View stays on and is disabled. The sentence under it is what the teammate is told.

<div class="demo-frame"><checkbox-group-access-demo /></div>

<<< ../../registry/checkbox-group-access-demo.tscl

## API

<component-api name="checkbox-group" />

## Keyboard

<key-table name="checkbox-group" />

## Source

Copy it into `src/components/ui/` as `checkbox-group.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `checkbox-group.tw.css`, imported where Tailwind runs.

<source-flavor name="checkbox-group">

<<< ../../registry/checkbox-group.css

<<< ../../registry/checkbox-group.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `checkbox-group`, `legend`, `checkbox` and `label`, and the checkbox rules it shares: `switch`, `checkbox-indicator`. The "all" box's label has `data-all`; each box's label has `data-checked`, `data-disabled`, and the "all" box's `data-indeterminate` when some are checked.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="checkbox-group" />
