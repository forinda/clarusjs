---
title: "Textarea"
group: "Form"
order: 3
description: "A native multi-line text field that grows with resize."
---

# Textarea

<p class="td-lead">A native multi-line text field that grows with resize.</p>

<div class="demo-frame"><textareaDemo /></div>

## When to use

<whenToUse name="textarea" />

## Usage

<<< ../../registry/textarea-demo.tscl

## Examples

### States

Enabled, disabled, read-only, and an error with its message linked by `aria-describedby`.

<div class="demo-frame"><textareaStatesDemo /></div>

<<< ../../registry/textarea-states-demo.tscl

### Characters left

A limit (`maxlength`) and what's left, read politely rather than on every key.

<div class="demo-frame"><textareaCountDemo /></div>

<<< ../../registry/textarea-count-demo.tscl

## API

<componentApi name="textarea" />

## Source

Copy it into `src/components/ui/` as `textarea.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<sourceFlavor name="textarea">

<<< ../../registry/textarea.tscl

<<< ../../registry/textarea.tw.tscl

</sourceFlavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `textarea`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="textarea" />
