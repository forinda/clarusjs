---
title: "OTP input"
group: "Form"
order: 17
description: "A one-time code shown as a box per digit; one native field, so paste and SMS autofill just work."
---

# OTP input

<p class="td-lead">A one-time code shown as a box per digit; one native field, so paste and SMS autofill just work.</p>

<div class="demo-frame"><otp-input-demo /></div>

## When to use

<when-to-use name="otp-input" />

## Usage

The part, `otp-field.tscl`, comes from `@clarusjs/ui-primitives`; the look is `otp-input.css`, imported once. It's one `<input autocomplete="one-time-code" inputmode="numeric">` laid, unseen, over the boxes: pasting a whole code, a phone offering the code from a text message, a password manager and screen readers all work as in any field, with none of the focus-juggling of a field per digit. What isn't a digit is dropped. `length` sets the number of boxes (6 unless you say); `(complete)` sends the code once they're all filled, and the form gets it as `name`. Bind it with `[(value)]`.

<<< ../../registry/otp-input-demo.tscl

## Keyboard

<key-table name="otp-input" />

A paste fills every box from the first; a click puts the caret on the box under the pointer (or the first empty one).

## Examples

### Verify a phone

The code is checked on `(complete)`, as soon as the last digit is in. A wrong one is cleared through `[(value)]`, with a reason, so the next can be typed straight away. The code here is 424242.

<div class="demo-frame"><otp-input-verify-demo /></div>

<<< ../../registry/otp-input-verify-demo.tscl

### Backup code

Two-step sign-in: six digits from an authenticator app, or an eight-digit backup code (`[length]="8"`) when the phone isn't at hand.

<div class="demo-frame"><otp-input-backup-demo /></div>

<<< ../../registry/otp-input-backup-demo.tscl

## API

<component-api name="otp-input" />

## Source

Copy it into `src/components/ui/` as `otp-input.css`. It's the same as `@clarusjs/ui`'s rules for these parts, so using both looks the same. Or the Tailwind version (switch below): the same look in Tailwind utilities, `otp-input.tw.css`, imported where Tailwind runs.

<source-flavor name="otp-input">

<<< ../../registry/otp-input.css

<<< ../../registry/otp-input.tw.css

</source-flavor>

## Styling

- **On the parts:** `class`, `style`, `id`, `aria-*` and `data-*` written on a part's tag (from `@clarusjs/ui-primitives`) land on its root element, merged with its own.
- **Selectors:** `data-part` names `otp-field`, `label`, `otp-control`, `otp-cells`, `otp-cell` and `otp-input`, and the field rules it shares: `field`, `select`, `control`, `description`, `error`, `option`. The root has `data-disabled`; a box has `data-filled`, and `data-active` where the caret is.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="otp-input" />
