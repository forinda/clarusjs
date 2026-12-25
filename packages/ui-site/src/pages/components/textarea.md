---
title: "Textarea"
group: "Form"
order: 3
description: "A native multi-line text field that grows with resize."
---

# Textarea

<p class="td-lead">A native multi-line text field that grows with resize.</p>

<div class="demo-frame"><textarea-demo /></div>

## When to use

<when-to-use name="textarea" />

## Usage

<<< ../../registry/textarea-demo.tscl

## Examples

### States

Enabled, disabled, read-only, and an error with its message linked by `aria-describedby`.

<div class="demo-frame"><textarea-states-demo /></div>

<<< ../../registry/textarea-states-demo.tscl

### Characters left

A limit (`maxlength`) and what's left, read politely rather than on every key.

<div class="demo-frame"><textarea-count-demo /></div>

<<< ../../registry/textarea-count-demo.tscl

## API

<component-api name="textarea" />

## Source

Copy it into `src/components/ui/` as `textarea.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="textarea">

<<< ../../registry/textarea.tscl

<<< ../../registry/textarea.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `textarea`.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="textarea" />
