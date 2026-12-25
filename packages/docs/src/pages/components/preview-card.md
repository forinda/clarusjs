---
title: "Preview card"
group: "Components"
order: 29
description: "A card that opens while a link is hovered or focused, anchored to it; the browser's interest invokers where it has them."
---

# Preview card

<p class="td-lead">A card that opens while a link is hovered or focused: a link preview, placed next to the link by CSS anchor positioning and flipped when there's no room.</p>

**Styled:** [Preview card on ui.clarusjs.com](https://ui.clarusjs.com/components/preview-card), ready to copy, in plain CSS or Tailwind.

<part-preview-card />

```tscl
@import uiPreviewCard from '@clarusjs/ui-primitives/preview-card.tscl'
@import uiPreviewCardTrigger from '@clarusjs/ui-primitives/preview-card-trigger.tscl'

<ui-preview-card-trigger target="repo-card" href="https://github.com/forinda/clarusjs">clarusjs</ui-preview-card-trigger>
<ui-preview-card id="repo-card">…</ui-preview-card>
```

- **`preview-card`**: **`id`**, and **`side`** (`top`, `bottom`, `left`, `right`), the side it opens on.
- **`preview-card-trigger`**: **`target`** (the card's id), **`href`**, **`openDelay`** and **`closeDelay`** in ms.
- **Ships nothing** where the browser has interest invokers (`interestfor`), which show and hide the card; elsewhere the trigger is a small island that opens it after the delay, at once on focus, and closes it on Escape or blur.
- **Supplementary:** the link works on its own, so put nothing in the card that someone needs and can't get from the link. A hint popover, it doesn't close other popovers.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
