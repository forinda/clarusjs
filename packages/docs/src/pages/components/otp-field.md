---
title: "OTP field"
group: "Components"
order: 19
description: "A one-time code, a box per digit, on one native input: SMS autofill, paste and screen readers work as in any field."
---

# OTP field

<p class="td-lead">A one-time code shown as a box per digit. Underneath it's one native input (<code>autocomplete="one-time-code"</code>, a number pad) laid over the boxes, so a phone's SMS autofill, a password manager, paste and screen readers work as in any field.</p>

**Styled:** [OTP field on ui.clarusjs.com](https://ui.clarusjs.com/components/otp-input), ready to copy, in plain CSS or Tailwind.

<part-otp-field />

```tscl
@import uiOtpField from '@clarusjs/ui-primitives/otp-field.tscl'

<ui-otp-field id="code" label="Verification code" name="code" [(value)]="code" (complete)="verify($event)" />
```

- **`[(value)]`** binds the code; **`name`** sends it with a form. **`length`** is the number of digits (6).
- **`(complete)`** sends the code once every box is filled.
- **Keyboard:** typing fills the next box, and a digit typed on a filled box replaces it; Backspace empties the box before; ← → Home End move between boxes. A pasted code fills every box, with anything that isn't a digit dropped.
- **Accessibility:** the boxes are `aria-hidden`; the input carries the label and the value. **Styling:** `data-active` on the box the caret is at.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
