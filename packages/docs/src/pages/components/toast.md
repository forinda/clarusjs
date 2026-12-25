---
title: "Toast"
group: "Components"
order: 13
description: "Short messages from anywhere with toast('Saved'), shown by one region: a polite live region, paused on hover, dismissed by Escape or a swipe."
---

# Toast

<p class="td-lead">Short messages any island sends with <code>toast('Saved')</code>, shown by one <code>&lt;toast-region&gt;</code> in your layout. It's a polite live region, so screen readers announce each message without moving focus.</p>

**Styled:** [Toast on ui.clarusjs.com](https://ui.clarusjs.com/components/toast), ready to copy, in plain CSS or Tailwind.

<part-toast />

```tscl
@import uiToastRegion from '@clarusjs/ui-primitives/toast-region.tscl'

<script lang="ts">
  import { toast } from '@clarusjs/ui-primitives'
  const save = () => toast('Saved', { type: 'success' })
  const archive = () => toast('Archived', { action: { label: 'Undo', onClick: restore } })
</script>

<button type="button" (click)="save()">Save</button>
<ui-toast-region />
```

- **`toast(message, options?)`** shows a message and returns its id, for `dismissToast(id)`. Options: **`type`** (`'success'`, `'error'`, `'info'`, `'warning'`), **`duration`** in ms (5000; `Infinity` until dismissed), **`action`** `{ label, onClick }` (a toast with one stays until dismissed) and **`icon`**.
- **One region,** in the layout: with [fragment navigation](/guide/fragment-navigation), mark it `data-cl-persist="toasts"` so toasts survive a page change. **`label`** names it ("Notifications"); give a second region on a page its own.
- **Your own look:** markup in `@slot('toast')`, or a kind's own in `@slot('success')` and the rest, one root element each. The region copies it and fills the parts it finds: `data-part` `toast-message`, `toast-action` (removed when there's none), `toast-close` and `toast-icon`.
- **Keyboard and pointer:** a toast is paused while hovered or focused; Escape or a swipe sideways dismisses it; its action runs and dismisses it.
- **`toast-region`** is a small island; `toast()` is a function any island imports.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
