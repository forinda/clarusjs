# @clarusjs/ui-primitives

Accessible behaviours for [clarusjs](https://clarusjs.com) components, as small DOM functions. Each takes an element
(and options) and returns how to stop it; a template hands it the element with `[use]`.

Styled components built on them, ready to copy into your project: [ui.clarusjs.com](https://ui.clarusjs.com).

```sh
pnpm add @clarusjs/ui-primitives
```

```tscl
<script>
  import { rovingFocus } from '@clarusjs/ui-primitives'
</script>

<div role="toolbar" aria-label="Formatting" [use]="(el) => rovingFocus(el)">
  <button>Bold</button> <button>Italic</button>
</div>
```

| Behaviour | Does |
|---|---|
| `rovingFocus(el, { items, orientation, loop })` (`roving-focus.js`) | one Tab stop for a group; arrow keys (RTL-aware), Home and End; disabled items skipped |
| `typeahead(el, { items, onMatch, timeout })` (`typeahead.js`) | typing jumps to the next item starting with it; a repeated key cycles |
| `dismiss(el, { onDismiss, exclude, focusOutside })` (`dismiss.js`) | Escape, a press outside or (opt-in) focus moving outside closes it; stacked layers; a cancelable `cl:dismiss` event |
| `enter(el)`, `exit(el)` (`transition.js`) | `data-state="open"` / `"closed"` with `data-starting-style` / `data-ending-style` for CSS transitions |
| `focusReturn(el)` (`focus-return.js`) | focus goes back to where it was when it stops |
| `position(floating, anchor, { side, align, offset, flip })` (`position.js`) | places a popup by its anchor, in the window; `data-side` and CSS variables |
| `toast(message, { action, duration, type, icon })`, `toast.promise(promise, messages)`, `updateToast(id, changes)`, `dismissToast(id)`, `toasts()`, `subscribeToasts(listener)`, `clearToasts()`, `createToaster(name)` (`toast.js`) | a toast queue any island can add to, and named ones; `<toast-region>` shows it |
| `toggleSidebar(nav)`, `SIDEBAR_KEY`, `SIDEBAR_SCRIPT` (`sidebar.js`) | the sidebar's collapsed state on `<html data-sidebar>`, remembered in `localStorage`, applied before the first paint |
| `resizeColumn(handle, { min, max, step, target, onResize })` (`resize-column.js`) | a table column's resize handle, dragged or moved with the arrow keys (RTL-aware) |
| `dragDrop(root, { onDrop, zones, accept, announce })` (`drag-drop.js`) | items into zones with the pointer, touch or the keyboard, announced as it goes |
| `swipe(el, { onSwipe, threshold })`, `swipeToClose(dialog)` (`swipe.js`) | a pointer or finger drag along one axis; far or fast enough, it's a swipe |
| `virtualList(viewport, { count, onRange, size, overscan })` (`virtual-list.js`) | which rows of a long list are in view, for a `@for` to render with padding around them |
| `virtualGrid(viewport, { rows, cols, onRange, rowSize, colSize, overscan, stickyTop })` (`virtual-grid.js`) | the rows and columns of a big grid in view, with WAI-ARIA's grid keys |
| `keyboardInset()` (`virtual-keyboard.js`) | `--ui-keyboard-inset` and `data-keyboard` on `<html>` while the on-screen keyboard is open |
| `calendarGrid(grid, { focus, onFocus, firstDay, min, max })` (`calendar-grid.js`) | a month of days' keys: ← → a day (mirrored right to left), ↑ ↓ a week, PageUp / PageDown a month (Shift: a year), Home / End the week's ends; then focuses the day's `data-date` cell |
| `tooltipTrigger(el, { target, delay })` (`tooltip-trigger.js`) | describes any element by its `<tooltip>` (a link, a focusable wrapper around a disabled button): hover, focus, Escape and blur, where the browser has no `interestfor` |
| `tree(el, { onSelect, onToggle })` (`tree.js`) | a `role="tree"`: levels, closed groups hidden, one tab stop, ↓ ↑ Home End, → opens or goes in, ← closes or goes up, a letter jumps, Enter, Space or a click selects |

Each is its own module, with no dependencies. The first eight come from the index too (the index's, all eight: about 3.8 KB gzip); import the rest by their path, as in `@clarusjs/ui-primitives/drag-drop.js`. Guide: https://clarusjs.com/guide/ui-primitives

Their options' types come from the index as well: `type RovingFocusOptions`, `type TypeaheadOptions`, `type DismissOptions`, `type PositionOptions` and `type ToastOptions` (`import type { RovingFocusOptions } from '@clarusjs/ui-primitives'`); the others' from their module.

## Parts

Headless `.tscl` components on the platform's own elements, no styles. Import them under your own names:

```tscl
@import uiDialog from '@clarusjs/ui-primitives/dialog.tscl'
```

| Part | Built on |
|---|---|
| `dialog`, `dialog-trigger`, `dialog-close` | `<dialog>` and command invokers (`commandfor`): no JavaScript |
| `popover`, `popover-trigger` | the `popover` attribute and CSS anchor positioning: no JavaScript |
| `tooltip`, `tooltip-trigger` | `popover="hint"` with anchor positioning; `interestfor` where the browser has it, else the trigger (an island) shows it on hover and focus |
| `preview-card`, `preview-card-trigger` | a hint popover anchored to a link, opened after a delay on hover and focus; the link works without it |
| `menu`, `menu-trigger`, `menu-list`, `menu-item` | a popover list opened by its trigger (`popovertarget`); the menu (an island) adds focus, arrow keys, typeahead and `(select)` |
| `menu-checkbox-item`, `menu-radio-group`, `menu-radio-item`, `menu-group`, `menu-label`, `menu-separator`, `menu-sub`, `menu-sub-trigger` | the rest of a menu: an on/off item (`[(checked)]`), one of a set (`[(value)]`), a labelled group, a heading, a line, and a submenu (→ opens it, ← closes it, a pointer resting on its trigger opens it); checkbox and radio items keep the menu open unless `closeOnSelect`; slots `icon`, `indicator`, `chevron`, and `shortcut` on items |
| `context-menu` | the same menu parts opened at the pointer by a right click, Shift+F10, the ContextMenu key or a long press |
| `menubar` | a row of menus: ← → between their triggers, ↓ opens one, and ← → in an open menu move to the next |
| `nav-menu`, `nav-menu-trigger`, `nav-menu-panel` | site navigation (disclosure buttons, no menu roles): each trigger opens its panel as a popover under the bar, on click or hover |
| `sidebar`, `sidebar-trigger` | a `<nav>` that collapses on a wide screen (`toggleSidebar`) and is a popover on a phone |
| `accordion-item` | `<details name>`: no JavaScript; `[disabled]`, an `icon` slot in place of the marker |
| `accordion` | an optional root around accordion-items: ↑ ↓ (wrapping), Home and End between their headers, disabled ones skipped; `orientation`, `loop`. A small island; without it, nothing ships |
| `tabs`, `tab-list`, `tab`, `tab-panel` | Radix-shaped; the parts read the selection from context, so the server writes their ARIA and `hidden`; the root is an island (`rovingFocus`) |
| `toolbar`, `toolbar-separator` | `role="toolbar"` with one Tab stop and arrow keys (`rovingFocus`) |
| `toggle` | a button with `aria-pressed`, `[(pressed)]` |
| `toggle-group`, `toggle-item` | toggles in a group, one pressed or several, `[(value)]` or `[(values)]`; arrow keys (`rovingFocus`) |
| `switch`, `checkbox` | a native checkbox in its label, `[(checked)]`; the checkbox's `[indeterminate]` is the mixed state, `data-state` names all three; an `indicator` slot for your own check icon |
| `checkbox-group`, `checkbox-item` | native checkboxes in a fieldset, read from the group's context; an optional "all" box with the mixed state; `[(value)]`, `(change)` |
| `radio-group`, `radio` | native radios in a fieldset; the radios read the group from context; the group is an island (`[(value)]`, `(change)`) |
| `field` | label, input, description and error wired by id; Base UI's `data-touched`, `data-dirty`, `data-invalid`; `prefix` and `suffix` slots, `control="textarea"` |
| `fieldset` | `<fieldset>` and `<legend>` with a description; `[disabled]` disables every control in it |
| `form-errors` | an error summary (`role="alert"`) linking to each field; a link focuses its field |
| `select` | a native `<select>`, the customizable one (`appearance: base-select`) where the browser has it; `[(value)]`, `(change)` |
| `combobox` | an input that filters a list as you type: one pick or several, options from the server, options with a description or disabled, `(change)` that a parent can cancel; compose mode (your own `data-part="option"` rows, wired in place); a `chevron` slot |
| `listbox` | `role="listbox"` on its own: options in groups, with descriptions, disabled; one pick or several; the active option by `aria-activedescendant`, from the list or from an `[input]` of yours; filtered by `[query]`; typeahead; `(select)` that can be cancelled; compose mode (your own `data-part="option"` rows, wired in place); an `empty` slot |
| `autocomplete` | a text input with a list of suggestions (`role="combobox"`), optionally completed inline; the text is the value |
| `chip-input` | values as removable chips, added with Enter or a comma (typed or pasted), each a hidden input for the form |
| `number-field` | a number input with − and + buttons, arrow keys, Page Up and Down, Home and End on its step grid; `[format]` shows it in a locale's form |
| `otp-field` | one native input for a one-time code (`autocomplete="one-time-code"`) laid over a box per digit: typing advances, Backspace goes back, arrows move, a paste fills every box; `[(value)]`, `(complete)` |
| `slider` | native range inputs, one thumb or two for a range (`[(value)]` or `[(range)]`): keys, drag and form values are the browser's; the island keeps a range's thumbs `gap` apart, moves the nearer one to a press on the track, and sets `--ui-slider-lo` / `--ui-slider-hi`; `readout`, `marks`, `format` |
| `file-drop` | a real `<input type="file">` behind its label (the drop zone): dropping, a list with previews and remove buttons, `accept` / `maxSize` / `maxFiles` checks with `(reject)` and a reason per file; the input holds exactly the listed files; `[(files)]`, `(change)` |
| `date-field`, `time-field` | a date or a time as segments (`role="spinbutton"`) in the locale's order, typed or stepped, with a hidden ISO value |
| `sortable-list` | a list reordered by drag or the keyboard (`dragDrop`), `[(value)]` |
| `toast-region` | shows the `toast()` queue (or a named toaster's, `toaster="name"`): once, in the layout; a live region, toasts swiped away (`swipe`), templates by kind, a changed toast filled again in place |

## Versioning

This package is at 0.x on purpose, outside clarusjs's 1.0 promise: a minor version may change or remove an export, and its release notes say so. See [Stability](https://clarusjs.com/guide/stability#other-packages).
