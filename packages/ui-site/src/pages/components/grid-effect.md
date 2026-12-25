---
title: "Grid effect"
group: "Misc"
order: 41
description: "Grid lines that react to a pointer or finger: a spotlight, a trail or a lean."
---

# Grid effect

<p class="td-lead">Grid lines that react to a pointer or finger: a spotlight, a trail or a lean.</p>

<div class="demo-frame"><grid-effect-demo /></div>

## When to use

<when-to-use name="grid-effect" />

## Usage

<<< ../../registry/grid-effect-demo.tscl

## Examples

### Launch hero

The spotlight follows the pointer; the button on top still takes the click.

<div class="demo-frame"><grid-effect-hero-demo /></div>

<<< ../../registry/grid-effect-hero-demo.tscl

### Empty dashboard

The cells the pointer crosses fill and fade, behind the one thing to do next.

<div class="demo-frame"><grid-effect-empty-demo /></div>

<<< ../../registry/grid-effect-empty-demo.tscl

## API

<component-api name="grid-effect" />

## Source

Copy it into `src/components/ui/`. Its `<style global>` holds its rules: change them there to change its look.

<<< ../../registry/grid-effect.tscl

<<< ../../registry/grid-effect.ts

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `grid-effect`; state attributes `data-effect` (its effect), `data-active` (a pointer is over its section).
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="grid-effect" />
