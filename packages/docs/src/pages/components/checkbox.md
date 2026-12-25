---
title: "Checkbox and checkbox group"
group: "Components"
order: 22
description: "A native checkbox in its label, bound two ways, with a mixed state; and a group whose value is one array, with an \"all\" box."
---

# Checkbox and checkbox group

<p class="td-lead">A native checkbox inside its label, bound two ways, and a group of them whose value is one array. Tab and Space are the browser's.</p>

**Styled:** [Checkbox and checkbox group on ui.clarusjs.com](https://ui.clarusjs.com/components/checkbox), ready to copy, in plain CSS or Tailwind.

<part-checkbox />

```tscl
@import uiCheckbox from '@clarusjs/ui-primitives/checkbox.tscl'
@import uiCheckboxGroup from '@clarusjs/ui-primitives/checkbox-group.tscl'
@import uiCheckboxItem from '@clarusjs/ui-primitives/checkbox-item.tscl'

<ui-checkbox label="I agree" [(checked)]="agreed" />

<ui-checkbox-group name="topping" label="Toppings" all="All toppings" [allValues]="['cheese', 'ham']" [(value)]="toppings">
  <ui-checkbox-item value="cheese" label="Cheese" />
  <ui-checkbox-item value="ham" label="Ham" />
</ui-checkbox-group>
```

- **`checkbox`**: **`label`**, **`[(checked)]`**, **`name`**, **`disabled`**. **`[indeterminate]`** sets the mixed state, which screen readers hear as "mixed"; a click on a mixed box checks it. **`@slot('indicator')`** takes your own check mark.
- **`checkbox-group`**: a fieldset with **`label`** as its legend and one **`name`**; **`[(value)]`** is the array of checked values. **`all`** adds an "all" box (its label) that checks **`allValues`**, and is mixed when only some are.
- **`(change)`** on the group comes first with the new array (`$info.reason`: `'toggle'` or `'all'`); `$info.cancel()` keeps the current one.
- **`checkbox-item`**: **`value`**, **`label`**, **`disabled`**; no script, it reads the group from [context](/guide/context), so the server writes which are checked.
- **Styling:** `data-state` (`checked`, `unchecked`, `indeterminate`), `data-checked` and `data-disabled` on the label.

From [`@clarusjs/ui-primitives`](/guide/ui-primitives#parts), styled by `@clarusjs/ui`: `@import '@clarusjs/ui/ui.css'` once, and change the look with its `--ui-` tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…). Without it, the part is unstyled and works the same.
