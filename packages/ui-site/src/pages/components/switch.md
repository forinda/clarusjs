---
title: "Switch"
group: "Form"
order: 15
description: "An on/off switch on a native checkbox."
---

# Switch

<p class="td-lead">An on/off switch on a native checkbox.</p>

<div class="demo-frame"><switch-demo /></div>

## When to use

<when-to-use name="switch" />

## Usage

<<< ../../registry/switch-demo.tscl

## Examples

### States

Off, on, and disabled either way.

<div class="demo-frame"><switch-states-demo /></div>

<<< ../../registry/switch-states-demo.tscl

### A settings list

Each switch with a line saying what it does.

<div class="demo-frame"><switch-settings-demo /></div>

<<< ../../registry/switch-settings-demo.tscl

### Saved first

A switch whose change is saved somewhere (a feature flag, a notification setting) asks before it changes: `(request)` gets the value a press wants, and `$info.cancel()` keeps the switch as it was, so the app saves and then sets `[checked]` (or doesn't, when the save fails). `[pending]` while it saves: the switch is `aria-busy`, ignores presses and keeps focus, since it isn't disabled; `data-pending` is for styling.

```tscl
<switch label="Production" [checked]="flags.prod" [pending]="saving" (request)="save($event); $info.cancel()" />
```

## API

<component-api name="switch" />

## Keyboard

<key-table name="switch" />

## Source

Copy it into `src/components/ui/` as `switch.tscl`. Its `<style global>` is the same as `@clarusjs/ui`'s rules for this part, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `switch.tw.tscl` copied as `switch.tscl` with `switch.tw.css` beside it.

<source-flavor name="switch">

<<< ../../registry/switch.tscl

<<< ../../registry/switch.tw.tscl

<<< ../../registry/switch.tw.css

</source-flavor>

## Styling

- **On the root:** this wrapper is an island around `switch.tscl` from `@clarusjs/ui-primitives`, and attributes on its tag don't reach that part yet (a framework limit). For `class`, `style`, `id`, `aria-*` or `data-*` on it, put them on a wrapping element of your own, or use `switch.tscl` from `@clarusjs/ui-primitives` directly: its root takes them, and these styles apply the same.
- **Selectors:** `data-part` names `switch`, `checkbox`, `checkbox-indicator` (the checkbox's `indicator` slot; these rules are shared).
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="switch" />
