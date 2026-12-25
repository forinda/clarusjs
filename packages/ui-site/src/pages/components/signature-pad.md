---
title: "Signature pad"
group: "Form"
order: 14
description: "Sign with a mouse, finger or pen, or type a name instead; the signature is a PNG its form sends."
---

# Signature pad

<p class="td-lead">Sign with a mouse, finger or pen, or type a name instead; the signature is a PNG its form sends.</p>

<div class="demo-frame"><signature-pad-demo /></div>

## When to use

<when-to-use name="signature-pad" />

## Usage

The signature is a PNG data URL (`data:image/png;base64,…`) in a hidden input named `name`, so a form sends it as it is; `(change)` gives it to you too, or `''` when it's empty. It's drawn on screen in the theme's text colour, and saved in dark ink on transparent, so it prints whatever the theme. A canvas can't be drawn with a keyboard: **Type instead** sets a typed name in a handwriting face, which becomes the signature.

<<< ../../registry/signature-pad-demo.tscl

## Examples

### Proof of delivery

Who took the parcel, and their signature: both sent with the form, the signature as a PNG under its name.

<div class="demo-frame"><signature-pad-delivery-demo /></div>

<<< ../../registry/signature-pad-delivery-demo.tscl

### Consent form

What is agreed to in plain words, then the box to tick and the signature that goes with it.

<div class="demo-frame"><signature-pad-consent-demo /></div>

<<< ../../registry/signature-pad-consent-demo.tscl

## API

<component-api name="signature-pad" />

## Source

Copy it into `src/components/ui/` as `signature-pad.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="signature-pad">

<<< ../../registry/signature-pad.tscl

<<< ../../registry/signature-pad.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `signature-pad`, `signature-canvas`, `signature-typed`, `signature-actions`, `signature-mode`, `signature-undo` and `signature-clear`; state attribute `data-typing` while typing a name.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="signature-pad" />
