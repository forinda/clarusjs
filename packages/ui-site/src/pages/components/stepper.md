---
title: "Stepper"
group: "Misc"
order: 20
description: "Where a visitor is in a few steps, as a list: complete, current and upcoming."
---

# Stepper

<p class="td-lead">Where a visitor is in a few steps, as a list: complete, current and upcoming.</p>

<div class="demo-frame"><stepper-demo /></div>

## When to use

<when-to-use name="stepper" />

## Usage

`steps` names the steps in order; `current` is the index of the one the visitor is on. Steps before it show as complete, with a check.

- **It's an `<ol>`:** the current step is `aria-current="step"`, and each step says its state in words too ("Contact, complete"), so it isn't shown by colour or a check alone.
- **It ships no JavaScript.** It shows what you pass: in a multi-step form, pass `form()`'s steps, as the example does, and it follows the form as the visitor moves between steps.

<<< ../../registry/stepper-demo.tscl

## Examples

### Order tracking

Where an order is: the steps behind it complete, and a line under them says what happens next.

<div class="demo-frame"><stepper-tracking-demo /></div>

<<< ../../registry/stepper-tracking-demo.tscl

### Workspace setup

Back and Next move through the steps, and the stepper follows; Finish completes them all.

<div class="demo-frame"><stepper-setup-demo /></div>

<<< ../../registry/stepper-setup-demo.tscl

## API

<component-api name="stepper" />

## Source

Copy it into `src/components/ui/` as `stepper.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="stepper">

<<< ../../registry/stepper.tscl

<<< ../../registry/stepper.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `stepper`, `stepper-step` (with `data-state`: `complete`, `current` or `upcoming`), `stepper-marker` and `stepper-label`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="stepper" />
