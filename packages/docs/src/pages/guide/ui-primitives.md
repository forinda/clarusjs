---
title: "UI primitives"
group: "Interactivity"
order: 11
description: "Accessible behaviours and headless parts from @clarusjs/ui-primitives with [use]: roving focus, typeahead, dismiss, positioning; dialog, tabs, menu and more."
---

# UI primitives

<p class="td-lead"><code>@clarusjs/ui-primitives</code> holds the behaviours accessible components share: arrow keys through a toolbar, typing to jump in a list, closing a popup on Escape. Each one is a function of an element that returns how to stop it, and a template hands it the element with <code>[use]</code>.</p>

Want them styled? [ui.clarusjs.com](https://ui.clarusjs.com) has components built on these parts, in plain CSS or Tailwind, to copy into your project and make your own.

```sh
pnpm add @clarusjs/ui-primitives
```

The package is TypeScript source, as its parts are `.tscl` files: Vite compiles both for your site, and your editor reads their types from the source. Import a behaviour by its documented path (`@clarusjs/ui-primitives/drag-drop.js` resolves to `src/drag-drop.ts`) in your components, pages and `src/head.ts`. Not in `vite.config.ts`: Node loads the config without compiling the package's TypeScript.

```tscl
<script>
  import { rovingFocus } from '@clarusjs/ui-primitives'
</script>

<div role="toolbar" aria-label="Formatting" [use]="(el) => rovingFocus(el)">
  <button>Bold</button> <button>Italic</button> <button>Clear</button>
</div>
```

<primitives-demo />

Tab into the toolbar, then use the arrow keys; Underline is disabled, so it's skipped. In the list, type `b` (again for the next b), and the arrow keys. Open *Details*, then press Escape or click outside: focus goes back to the button.

## `[use]`

Each behaviour is handed its element with [`[use]`](/guide/events#on-an-element-use): `[use]="fn"` calls `fn(element)` in the browser once the island attaches, and the function it returns (each behaviour returns how to stop it) runs when the element goes. Give a list to run several: `[use]="[focusReturn, enter]"`. `[use]` takes any function, not only these: `[use]="(el) => el.focus()"`.

## The behaviours

Each is its own module, so an island ships only the ones it imports (the index's, all eight: about 3.6 KB gzip).

### rovingFocus

`rovingFocus(el, { items, orientation, loop, focusableWhenDisabled, activeDescendant, onMove })`: one Tab stop for a group. The current item has `tabindex="0"`, the others `-1`; arrow keys move between the enabled items (by `orientation`: `'horizontal'`, `'vertical'` or `'both'`, flipped in right-to-left text), Home and End jump, and `loop: false` stops at the ends. The current item is the one focused last, else one marked `aria-selected`, `aria-checked`, `aria-current` or `data-highlighted`, else the first enabled one, else the first item, so a group whose items are all `aria-disabled` is still reached with Tab (a `[disabled]` button can't take focus, so a group of those has no Tab stop). `focusableWhenDisabled: true` {since=0.8.0} lets the arrows move onto `aria-disabled` items too, so they can be found and their tooltip read, as WAI-ARIA has it for toolbars; `[disabled]` ones still can't take focus. `<toolbar>` turns it on.

`activeDescendant: true` {since=0.8.0} keeps focus on `el` instead, as a listbox or a combobox's input does: the arrows, Home and End mark the current item with `data-highlighted` (and give it an `id` if it has none), point `el`'s `aria-activedescendant` at it and scroll it into view, and no `tabindex` changes. The items are `el`'s, or those of the element its `aria-controls` names (an input and the listbox it controls). Nothing is highlighted until a key moves; ↑ from there goes to the last item. Style the highlight with `[data-highlighted]`.

```tscl
<ul role="listbox" tabindex="0" aria-label="Fruit"
  [use]="[(el) => rovingFocus(el, { orientation: 'vertical', activeDescendant: true }),
          (el) => typeahead(el, { current: () => el.querySelector('[data-highlighted]'), onMatch: (item) => { … } })]">
  <li role="option">Apple</li> <li role="option">Banana</li> <li role="option">Cherry</li>
</ul>
```

<roving-active-demo />

### typeahead

`typeahead(el, { items, onMatch, text, current, timeout })`: typing moves to the next item whose text starts with what was typed. The same key again (`b`, `b`) cycles through the items starting with it; a pause (500 ms) starts over. By default the match is focused, and the search starts after the focused item; `current` {since=0.8.0} names another one to start from, such as the highlighted item of a list in active-descendant mode.

### dismiss

`dismiss(el, { onDismiss, exclude })`: calls `onDismiss(reason, event)` on Escape (`'escape-key'`) or a press outside `el` (`'outside-press'`). Layers stack: Escape closes the topmost one only, and a press inside a popup opened from this one isn't outside it. `exclude()` lists elements that don't count as outside, like the button that opens it (which toggles it itself). Before closing, `el` gets a cancelable `cl:dismiss` event: `preventDefault()` keeps it open.

With `focusOutside: true`, focus moving outside it closes it too (`'focus-outside'`): Tab past a popover and it goes, while focus moving into a popup opened from it or onto an `exclude()`d element doesn't count. A function, `focusOutside: (next) => …`, decides for each element focused. Use it for non-modal layers only; a modal one keeps focus inside.

### enter and exit

`enter(el)` marks an element `data-state="open"`, with `data-starting-style` for its first frame; `exit(el)` marks it `data-state="closed"` with `data-ending-style` until its and its children's animations finish, infinite ones (a spinner) aside. It resolves `true` once closed (then remove or hide the element) and `false` if `enter(el)` opened it again meanwhile: `if (await exit(el)) el.hidden = true`. Style the transition from those attributes:

```css
.popup { transition: opacity 150ms; }
.popup[data-starting-style], .popup[data-ending-style] { opacity: 0; }
```

One state attribute across the parts that open and close in JavaScript {since=0.7.0}: `enter()` and `exit()`, toasts, the combobox, autocomplete and navigation menu roots all write `data-state="open"` or `"closed"`, so `[data-state='open']` selectors (shadcn's and Radix's habit) work on each. Toggles keep `on`/`off`, the sidebar `open`/`collapsed`, and checkboxes `checked`/`unchecked`/`indeterminate`; parts built on native elements keep the native state (`[open]`, `:popover-open`). The `data-open` and `data-closed` aliases are gone since 0.38: select on `data-state`.

### focusReturn

`focusReturn(el)` remembers what has focus; when it stops, focus goes back there (if focus is in `el`, or nowhere). Put it first in a popup's `[use]`, so it runs last.

### position

`position(floating, anchor, { side, align, offset, flip })` places `floating` next to `anchor` (fixed), inside the window, on scroll and resize too, and flips to the other side when there's no room. It sets `data-side` and `data-align`, and the CSS variables `--anchor-width`, `--anchor-height`, `--available-width`, `--available-height` and `--transform-origin`.

Inside a scrolling panel, a dialog or a demo stage, give it a `boundary` {since=0.8.0}: an element, or a function that returns a rect. It flips, clamps and sizes `--available-*` within that box instead of the window, keeping `padding` px from its edges:

```ts
position(popover, trigger, { side: 'bottom', boundary: stage, padding: 8 })
position(menu, button, { boundary: () => button.closest('[data-scroll]')!.getBoundingClientRect() })
```

### resizeColumn

`resizeColumn(handle, { min, max, step, target, onResize })` makes `handle`, inside a `<th>`, the column's resize handle: a focusable vertical `separator` with the width as its value. Drag it, or use the arrow keys (by `step`, 16 px), Home and End (to `min` and `max`); right to left, they follow the line. It sets the column's `style.width` as it goes (`target` sizes another element), and `onResize(width)` gets the width to keep at the end of a drag and on each key. Name the handle (`aria-label="Resize Name"`). It isn't in the package's index, to keep that small: import it as `@clarusjs/ui-primitives/resize-column.js`.

### tooltipTrigger {since=0.8.0}

`tooltipTrigger(el, { target, delay })` makes any element the trigger of the `<tooltip>` whose id is `target`: it sets `aria-describedby` and the anchor, then shows the tooltip on hover (after `delay`, 300 ms) and focus, keeps it while the pointer is on it, and closes it on Escape, blur or leaving. `<tooltip-trigger>` is a button built on it (`type="submit"` in a form); use the function for what a button can't be, such as the "why is this disabled?" hint, where a disabled button gets no hover or focus: wrap it in a focusable element.

```tscl
<span tabindex="0" [use]="(el) => tooltipTrigger(el, { target: 'why' })"><button type="submit" disabled>Publish</button></span>
<tooltip id="why">Add a title first</tooltip>
```

Import it as `@clarusjs/ui-primitives/tooltip-trigger.js`.

In a toolbar, wrap the triggers in an element with `data-tooltip-group` {since=0.8.0}. Once one tooltip has shown, the others open without the delay while it's open and for 300 ms after it closes (the attribute's value sets that time in ms). Moving along a row of icon buttons then shows each hint at once, as desktop toolbars do. `<tooltip-trigger [delay]="500">` sets one trigger's delay. Browsers with `interestfor` show `<tooltip-trigger>`'s tooltips themselves, with their own delay, so there the group changes nothing.

```tscl
<div role="toolbar" aria-label="Format" data-tooltip-group="400">
  <tooltip-trigger target="tip-bold">B</tooltip-trigger>
  <tooltip-trigger target="tip-italic">I</tooltip-trigger>
</div>
```

### The others

These aren't in the index either: import each from its own path. Their pages on ui.clarusjs.com show them working, with their options.

| Behaviour | Path | What it does |
|---|---|---|
| [`dragDrop(root, { onDrop, items, zones, accept, announce })`](https://ui.clarusjs.com/components/drag-drop) | `drag-drop.js` | items (`[data-drag]`) dragged between zones (`[data-drop]`) by pointer, touch or keyboard, announced; `onDrop` says where one went and your state moves it |
| [`swipe(el, { onSwipe, axis, directions, threshold })`](https://ui.clarusjs.com/components/swipe), `swipeToClose(dialog)` | `swipe.js` | an element dragged along one axis calls `onSwipe(direction)` past the threshold; `swipeToClose` closes a sheet dragged toward its side |
| [`virtualList(viewport, { count, onRange, size, overscan })`](https://ui.clarusjs.com/components/virtual-list) | `virtual-list.js` | the rows of a long list in view, measured as they render; you render that slice with `@for` |
| [`virtualGrid(viewport, { rows, cols, onRange, rowSize, colSize, overscan, stickyTop })`](https://ui.clarusjs.com/components/virtual-grid) | `virtual-grid.js` | the same for rows and columns, with the grid's keyboard |
| [`keyboardInset()`](https://ui.clarusjs.com/components/virtual-keyboard) | `virtual-keyboard.js` | sets `--ui-keyboard-inset` and `data-keyboard` on `<html>` while a phone's on-screen keyboard is open |
| [`calendarGrid(grid, { focus, onFocus, firstDay, min, max })`](https://ui.clarusjs.com/components/calendar) | `calendar-grid.js` | a month of days' keys: ← → a day (swapped right to left), ↑ ↓ a week, PageUp / PageDown a month (Shift: a year), Home / End the week's ends; `onFocus(day)` shows that day, then its `data-date` cell gets focus. `addDays` and `addMonths` come with it |
| [`tree(el, { onSelect, onToggle })`](https://ui.clarusjs.com/components/tree) {since=0.8.0} | `tree.js` | a `role="tree"`: each item's `aria-level`, closed items' groups hidden, one Tab stop; ↓ ↑ Home End through the items in view, → opens an item or goes to its first child, ← closes it or goes to its parent (mirrored right to left), a letter jumps to the next item starting with it, Enter, Space or a click selects (`aria-selected`, `onSelect`) |

## Toasts

`toast(message, options)` shows a short message and returns its id; `<ui-toast-region>` ([Toast on ui.clarusjs.com](https://ui.clarusjs.com/components/toast)), once in a layout, shows the queue. Any island can call it: the queue is shared, however the bundle is split.

```ts
import { toast } from '@clarusjs/ui-primitives'

toast('Saved', { type: 'success' })
toast('Message deleted', { action: { label: 'Undo', onClick: restore } })
```

| Option | What it does |
|---|---|
| `duration` | milliseconds shown, paused while hovered or focused; default 5000, or `Infinity` (until dismissed) for a toast with an `action` |
| `action` | `{ label, onClick }`: one button; pressing it runs `onClick`, then dismisses the toast |
| `type` | `'success'`, `'error'`, `'info'`, `'warning'` or `'loading'` {since=0.8.0}: the region styles it by `data-type`, with an icon and the kind in words; a loading toast stays until it's updated |
| `icon` | `false`: no icon |

### Loading, then done {since=0.8.0}

`updateToast(id, changes)` changes a toast where it is: its message, type and action, the same element, so focus inside it stays, and its timer starts again. `toast.promise(promise, { loading, success, error })` does it for a promise: a loading toast, then the success message or the error one (each a string, or a function of the value or error).

```ts
const id = toast('Exporting contacts…', { type: 'loading' })
updateToast(id, { message: 'Export ready', type: 'success', action: { label: 'Download', onClick: download } })

toast.promise(sync(), { loading: 'Syncing…', success: 'Synced', error: (e) => `Sync failed: ${(e as Error).message}` })
```

### A queue of its own {since=0.8.0}

`createToaster(name)` is a named queue, with the same functions: `toast`, `updateToast`, `dismissToast`, `toasts`, `subscribe` and `clear`. `<toast-region toaster="panel">` shows only that queue, and the default region never shows it. The name makes the same queue in every island, as the default one is.

```ts
const panel = createToaster('panel')
panel.toast('Draft saved')
```

To show the queue your own way: `toasts()` is every toast, oldest first (`{ id, message, action, duration, type, icon }`); `subscribeToasts(listener)` calls `listener` now and on every change, and returns how to stop; `dismissToast(id)` removes one; `clearToasts()` removes all of them (in tests, or a page that resets).

## Sidebar

The sidebar's collapsed state on a wide screen is `data-sidebar="open"` or `"collapsed"` on `<html>`, remembered in `localStorage` under `SIDEBAR_KEY` (`'ui-sidebar'`). `toggleSidebar(nav)` flips it, sets `nav`'s `data-state` to match, and returns the new state; `<ui-sidebar-trigger>` ([Sidebar on ui.clarusjs.com](https://ui.clarusjs.com/components/sidebar)) calls it. `SIDEBAR_SCRIPT` applies a remembered collapse before the first paint, so the page doesn't jump: put it in the `<head>` as an inline script from [`transformHead`](/reference/vite-plugin#head) in `src/head.ts`.

```ts
// src/head.ts
import { SIDEBAR_SCRIPT } from '@clarusjs/ui-primitives/sidebar.js'

export function transformHead(head: string): string {
  return `${head}<script>${SIDEBAR_SCRIPT}</script>`
}
```

## Parts

Headless components in the same package, as `.tscl` files: they render the platform's own elements with their ARIA and state attributes, and no styles. Import them under a name of your own (`<dialog>` and `<switch>` are already HTML and SVG tags):

```tscl
@import uiDialog from '@clarusjs/ui-primitives/dialog.tscl'
@import uiDialogTrigger from '@clarusjs/ui-primitives/dialog-trigger.tscl'
@import uiDialogClose from '@clarusjs/ui-primitives/dialog-close.tscl'

<ui-dialog-trigger target="confirm">Delete file…</ui-dialog-trigger>
<ui-dialog id="confirm">
  @slot('title') { Delete this file? }
  <p>It can't be undone.</p>
  <ui-dialog-close target="confirm">Cancel</ui-dialog-close>
</ui-dialog>
```

<parts-demo />

| Part | Built on | JavaScript |
|---|---|---|
| `dialog.tscl`, `dialog-trigger.tscl`, `dialog-close.tscl` | `<dialog>` opened with the browser's command invokers (`commandfor`, `command="show-modal"`); focus kept in it, the page inert, Escape and (`dismissible`) a click outside close it | none |
| `popover.tscl`, `popover-trigger.tscl` | the `popover` attribute and `popovertarget`, placed by CSS anchor positioning (`side`, `align`), flipping when there's no room | none |
| `tooltip.tscl`, `tooltip-trigger.tscl` | a hint popover (`popover="hint"`) anchored to its trigger, which it describes; shown on hover and focus, closed by Escape. Browsers with `interestfor` do it themselves ([Tooltip](/components/tooltip)) | none where the browser has `interestfor`; else a small island |
| `menu.tscl`, `menu-trigger.tscl`, `menu-list.tscl`, `menu-item.tscl` | a menu button: a popover list opened by its trigger (open, close, Escape, click outside from the browser); focus moves in on open, ↑ ↓ Home End and typeahead (`rovingFocus`, `typeahead`), `(select)` ([Menu](/components/menu)) | a small island (the menu) |
| `menu-checkbox-item.tscl`, `menu-radio-group.tscl`, `menu-radio-item.tscl`, `menu-group.tscl`, `menu-label.tscl`, `menu-separator.tscl`, `menu-sub.tscl`, `menu-sub-trigger.tscl` | inside a menu's (or context menu's) list: `role="menuitemcheckbox"` with `[(checked)]`, `role="menuitemradio"` in a group with `[(value)]` (both keep the menu open unless `closeOnSelect`), a group named by its label, a separator, and a submenu beside its trigger: → or Enter opens it on its first item, ← or Escape closes it back on the trigger, a pointer resting on the trigger opens it (`hoverDelay`). Separators, labels and a closed submenu's items are passed by arrows and typeahead. Slots: `icon` on every item, `indicator` (the check or dot, drawn by CSS when empty), `chevron` on the submenu trigger; `shortcut` shows a key ([Menu](/components/menu)) | the checkbox item and radio group are small islands; the rest none |
| `accordion-item.tscl` | `<details>`; the same `group` makes items exclusive; `[disabled]` keeps one shut; an `icon` slot replaces the marker | none |
| `accordion.tscl` | optional, around accordion-items: ↑ ↓ (wrapping, unless `[loop]="false"`), Home and End between their headers, disabled ones skipped; `orientation="horizontal"` for → ← | a small island, only if you use it |
| `tabs.tscl`, `tab-list.tscl`, `tab.tscl`, `tab-panel.tscl` | Radix-shaped tabs: the parts read the selection from [context](/guide/context), so the server writes their ARIA and `hidden`; arrow keys, Home and End (`rovingFocus`); `[(value)]`, `(change)` ([Tabs](/components/tabs)) | a small island (the root) |
| `radio-group.tscl`, `radio.tscl` | native radios in a fieldset (arrow keys and one Tab stop from the browser); the radios read the group from [context](/guide/context); `[(value)]`, `(change)` ([Radio group](/components/radio)) | a small island (the group) |
| `switch.tscl`, `checkbox.tscl` | a native checkbox in its label (`role="switch"` for the switch), `[(checked)]`; the checkbox's `[indeterminate]` is the mixed state (`data-state="indeterminate"`), cleared by a click; the checkbox's `indicator` slot takes your own check icon | a small island |
| `field.tscl` | label, input, description and error wired by id; the error shows once left, or with `[show]`; a `prefix` and `suffix` slot beside the input (a click on text there focuses it), and `control="textarea"` with `[rows]` {since=0.8.0} | a small island |
| `select.tscl` | a native `<select>`, the customizable one (`appearance: base-select`) where the browser has it; `[(value)]`, `(change)` | a small island |
| `combobox.tscl` | an input that filters a list as you type: one pick or several, options from the server, options with a `description` (matched too) or `disabled` (skipped by the keys), `(change)` that a parent can cancel ([Forms](/guide/forms#a-combobox)); compose mode (your own `<li data-part="option" data-value>` rows, wired in place, never re-rendered); a `chevron` slot | an island |
| `listbox.tscl` | `role="listbox"` on its own: options in groups (`group`), with descriptions, disabled; `[(value)]` or `[(values)]`; ↑ ↓ Home End, typeahead, Enter picks; the active option by `aria-activedescendant`, from the list or from an `[input]` that keeps focus while `[query]` filters; compose mode (your own `data-part="option"` rows, wired in place, never re-rendered); an `empty` slot ([Listbox on ui.clarusjs.com](https://ui.clarusjs.com/components/listbox)) | an island |
| `otp-field.tscl` | one `<input autocomplete="one-time-code" inputmode="numeric">` laid over a box per digit, so SMS autofill and paste work as in any field: typing advances, a digit on a filled box replaces it, Backspace goes back, ← → Home End move; `[(value)]`, `(complete)` ([OTP input on ui.clarusjs.com](https://ui.clarusjs.com/components/otp-input)) | a small island |
| `slider.tscl` | native range inputs: one thumb (`[(value)]`), or two for a range (`[(range)]`) kept `gap` apart and never crossed; a press on the track between them moves the nearer one; `--ui-slider-lo` / `--ui-slider-hi` for the fill; `readout`, `marks`, `[format]` ([Range slider on ui.clarusjs.com](https://ui.clarusjs.com/components/range-slider)) | a small island |
| `file-drop.tscl` | a real `<input type="file">` behind its label, the drop zone, so it picks and sends files without JavaScript; the island adds dropping, a list with previews and remove buttons, and the checks (`accept`, `maxSize`, `maxFiles`), refusing the rest with `(reject)` and a reason each (`'type' \| 'size' \| 'count'`); the input holds exactly the listed files; `[(files)]` ([File upload on ui.clarusjs.com](https://ui.clarusjs.com/components/file-upload)) | a small island |
| `context-menu.tscl` | the menu for what's inside it, opened where you right-click, by Shift+F10 or the ContextMenu key, or a long press; it holds a `menu-list` of the menu's own items and keys | a small island |
| `menubar.tscl` | a row of menus, WAI-ARIA's menubar: ← → between their triggers (one Tab stop), ↓ opens one, ← → inside an open one move to the next, hovering switches while one is open | a small island |
| `nav-menu.tscl`, `nav-menu-trigger.tscl`, `nav-menu-panel.tscl` | site navigation with dropdown panels (a mega menu), no menu roles: links stay links, triggers open popover panels under the bar, one at a time | a small island (the root); the trigger and panel none |
| `preview-card.tscl`, `preview-card-trigger.tscl` | a hint popover that opens while a link is hovered or focused, anchored to it | none where the browser has `interestfor`; else a small island (the trigger) |
| `toggle.tscl` | a button that's on or off (`aria-pressed`), `[(pressed)]` | a small island |
| `toggle-group.tscl`, `toggle-item.tscl` | toggles that belong together, one Tab stop with arrow keys; `type="single"` (`[(value)]`) or `"multiple"` (`[(values)]`); the items read the group from [context](/guide/context) | a small island (the group) |
| `toolbar.tscl`, `toolbar-separator.tscl` | a row of controls that's one Tab stop, arrows between its buttons and links (text fields keep theirs); a separator between groups | a small island (the toolbar); the separator none |
| `fieldset.tscl` | a native `<fieldset>` and `<legend>`, `[disabled]` the browser's, an optional description; invalid fields inside mark it in CSS | none |
| `checkbox-group.tscl`, `checkbox-item.tscl` | native checkboxes in a fieldset, one name, their value one array (`[(value)]`); an optional "all" box with the mixed state; the items read the group from context | a small island (the group) |
| `number-field.tscl` | a native number input between − and + buttons; PageUp/PageDown, Home/End and (with `wheel`) the mouse wheel; steps on the step grid within min and max; `[(value)]` | a small island |
| `date-field.tscl`, `time-field.tscl` | a date or time typed in segments, each a spinbutton, in the locale's order (and 12- or 24-hour clock); ↑ ↓ step, digits fill and move on; `[(value)]` as `YYYY-MM-DD` or `HH:MM` once complete | a small island |
| `autocomplete.tscl` | a text field with suggestions: what's typed is the value; ↓ ↑ through the matches, Enter or a click takes one, `[inline]` completes in place | an island |
| `chip-input.tscl` | values typed into one field, each a chip; Enter or a comma adds, Backspace removes the last, `[(values)]`, a hidden input per value with `name` | an island |
| `form-errors.tscl` | the summary after a failed submit: an alert of links that focus their fields | a small island |
| `sortable-list.tscl` | reorder by dragging or by keyboard (Space picks up, ↑ ↓ move, Space drops, Escape cancels), each step announced; `[(value)]` the order | an island |
| `sidebar.tscl`, `sidebar-trigger.tscl` | the app's navigation beside the page: inline and collapsible (remembered) on a wide screen, a popover on a phone | none (the trigger: a small island) |
| `toast-region.tscl` | where `toast('…')` messages appear; your markup in `@slot('toast')` (and per kind), copied for each | a small island |

A label with more than text, a chip, a price or a second line, goes in the `label` slot of `radio`, `checkbox-item` and `switch`, and the `legend` slot of `fieldset`, inside the same `data-part="label"` (`"legend"`) element, so a click anywhere on it still toggles the control {since=0.8.0}. Leave the `label` (`legend`) prop out then:

```tscl
<radio value="year">@slot('label') { Yearly <span class="chip">Save 20%</span> }</radio>
```

Every part's inputs, models, events, slots, `data-part` names and state attributes, read from its file: the [ui-primitives reference](/reference/ui-primitives).

- **Style them from their attributes:** `data-part` names each element; state is in the platform's own (`dialog[open]`, `:popover-open`, `details[open]`, `:checked`) and in Base UI's `data-` names where it isn't (`data-checked`, `data-disabled`, `data-side`, `data-align`; on a field, `data-touched`, `data-dirty`, `data-filled`, `data-invalid`).
- **Attributes you add land on their root** (`id`, `aria-*`, `data-*`: see [Attributes on a component](/guide/components#attributes-on-a-component)), and a `class` merges.
- **Field sends `(blur)`** ([component events](/guide/events#from-a-child-island-to-its-parent)).

