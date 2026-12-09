# @clarusjs/ui

## 0.6.0

### Minor Changes

- [#808](https://github.com/forinda/clarusjs/pull/808) [`c44160a`](https://github.com/forinda/clarusjs/commit/c44160ad19e06317df1e42588f241df6a5f7dff2) Thanks [@forinda](https://github.com/forinda)! - `data-reserve-error` on a field, or on the form around it, keeps a line for each field's error ([#780](https://github.com/forinda/clarusjs/issues/780)): showing or clearing it moves nothing below, so a press on the button under a field (a stepped form's "Next") isn't lost when the field's error appears as it is left. One line: a longer message ends in an ellipsis on screen and is still read out whole.

### Patch Changes

- [#882](https://github.com/forinda/clarusjs/pull/882) [`8b59d2a`](https://github.com/forinda/clarusjs/commit/8b59d2aaa516c2390701f459491fc4c38d3ca5aa) Thanks [@AyushPaul26](https://github.com/AyushPaul26)! - Prevent the page from scrolling behind a modal dialog or sheet while keeping the modal's content scrollable.

- [#979](https://github.com/forinda/clarusjs/pull/979) [`44d4d7a`](https://github.com/forinda/clarusjs/commit/44d4d7ae95838b418e10ad581e8962f0452fe4ff) Thanks [@forinda](https://github.com/forinda)! - Toasts raised while a modal dialog is open show above it and can be used: a modal makes the rest of the page inert and covers it, so a toast's Undo couldn't be reached. While one is open, `<toast-region>` moves its list into the topmost modal as a popover and brings it back when the dialog closes. Escape on a toast in a dialog dismisses the toast, not the dialog. `ui.css` places the list when it's a popover.
- Updated dependencies [[`77c1456`](https://github.com/forinda/clarusjs/commit/77c14565c2032ba01d27a85ed0f1f750985f3f9a), [`15518bb`](https://github.com/forinda/clarusjs/commit/15518bb0a78578e6294bd692f4ec20527d15fd36), [`44d4d7a`](https://github.com/forinda/clarusjs/commit/44d4d7ae95838b418e10ad581e8962f0452fe4ff), [`3f7c0ea`](https://github.com/forinda/clarusjs/commit/3f7c0ead4d3f88d7753ba7f71b254bc301064fac), [`3a8e195`](https://github.com/forinda/clarusjs/commit/3a8e195ae6ac3bc5da0558b2311c215b45f9b287)]:
  - @clarusjs/ui-primitives@0.4.4

## 0.5.0

### Minor Changes

- [#725](https://github.com/forinda/clarusjs/pull/725) [`be1ad90`](https://github.com/forinda/clarusjs/commit/be1ad90ad7339864b2db65ef9cdf7bbaf7b992b8) Thanks [@forinda](https://github.com/forinda)! - Styles for the autocomplete: the field's control with the combobox's list below.

- [#716](https://github.com/forinda/clarusjs/pull/716) [`cd8cebf`](https://github.com/forinda/clarusjs/commit/cd8cebf2ce62c08a6b95afd3d452bc37169b3a9c) Thanks [@forinda](https://github.com/forinda)! - Styles for the checkbox group: a fieldset with its legend, the "all" box set off from the others by a rule.

- [#725](https://github.com/forinda/clarusjs/pull/725) [`cd0f84b`](https://github.com/forinda/clarusjs/commit/cd0f84b7e006fce80b0490bea4e3fb1168c65c86) Thanks [@forinda](https://github.com/forinda)! - Styles for the date and time fields (segments in one control, the focused one highlighted, 24px targets), and for the context menu (no iOS long-press callout over what it holds).

- [#725](https://github.com/forinda/clarusjs/pull/725) [`b1481b5`](https://github.com/forinda/clarusjs/commit/b1481b5012e5da7a692d340e50566fa87f4e5a8a) Thanks [@forinda](https://github.com/forinda)! - Logical properties where a side mattered ([#689](https://github.com/forinda/clarusjs/issues/689)), so `dir="rtl"` mirrors the styles: toggle group joins, the switch's thumb (now moved by `inset-inline-start`), chips' padding, the virtual grid's cell borders, the sidebar, and the toast region's corner and stripes.

- [#725](https://github.com/forinda/clarusjs/pull/725) [`a68b830`](https://github.com/forinda/clarusjs/commit/a68b830e7dc67add9cbbfa90531b0c69a4c2d1a5) Thanks [@forinda](https://github.com/forinda)! - Styles for drag and drop: grab cursors and no touch scrolling on items, a lifted grabbed item, an outlined zone under it, a line where it would land.

- [#718](https://github.com/forinda/clarusjs/pull/718) [`3ac8b12`](https://github.com/forinda/clarusjs/commit/3ac8b12df83d7a6853f593f04661a7ea468f3e17) Thanks [@forinda](https://github.com/forinda)! - Styles for the fieldset: a bordered group with the legend on its border, the error colour when a field inside is invalid, dimmed when disabled.

- [#725](https://github.com/forinda/clarusjs/pull/725) [`80b8de7`](https://github.com/forinda/clarusjs/commit/80b8de79862e0cdd3d1c6d9c0f65d32b5af18e7a) Thanks [@forinda](https://github.com/forinda)! - Styles for the form error summary: edged in the danger colour, its links underlined in it.

- [#725](https://github.com/forinda/clarusjs/pull/725) [`0d333f5`](https://github.com/forinda/clarusjs/commit/0d333f531c5cad25a74d2cb0e0744ec408473c08) Thanks [@forinda](https://github.com/forinda)! - Styles for the menubar: its menus' triggers in a row, quiet until hovered or open.

- [#725](https://github.com/forinda/clarusjs/pull/725) [`2b466e6`](https://github.com/forinda/clarusjs/commit/2b466e6806e62c155b56438f459c9737d93e8848) Thanks [@forinda](https://github.com/forinda)! - Styles for the navigation menu: links and triggers in a row, a moving indicator under the open one, panels under the bar.

- [#715](https://github.com/forinda/clarusjs/pull/715) [`aa40446`](https://github.com/forinda/clarusjs/commit/aa4044687ac6e0faa5eb3b6cebad3cb9902abe32) Thanks [@forinda](https://github.com/forinda)! - Styles for the number field: one bordered control with − and + around the input, its focus ring on the group, the browser's own spin buttons hidden, and the formatted reading below.

- [#725](https://github.com/forinda/clarusjs/pull/725) [`33b0baa`](https://github.com/forinda/clarusjs/commit/33b0baa370343a252076b0adbf3747b874dadce4) Thanks [@forinda](https://github.com/forinda)! - Styles for the preview card: a popover card beside a dotted-underlined link.

- [#725](https://github.com/forinda/clarusjs/pull/725) [`d2a886e`](https://github.com/forinda/clarusjs/commit/d2a886ea0065727e0d2959611bc66b9447544bde) Thanks [@forinda](https://github.com/forinda)! - Styles for the sortable list: rows as cards in a column.

- [#725](https://github.com/forinda/clarusjs/pull/725) [`b2c4a13`](https://github.com/forinda/clarusjs/commit/b2c4a13c8e086e46a6c1b7dd652bd01ff2f3a5b1) Thanks [@forinda](https://github.com/forinda)! - Styles for swipe: `touch-action` along the other axis, a slide back when let go short, a grabbing cursor while swiped.

- [#725](https://github.com/forinda/clarusjs/pull/725) [`b85b3cd`](https://github.com/forinda/clarusjs/commit/b85b3cd7bad2e6db47298502a82f72a6eccef478) Thanks [@forinda](https://github.com/forinda)! - Styles for the toolbar: its controls in a row or a column, quiet buttons and links, separators between groups.

- [#725](https://github.com/forinda/clarusjs/pull/725) [`9bca556`](https://github.com/forinda/clarusjs/commit/9bca556b6e4d001c3859082983e9e9f83783e811) Thanks [@forinda](https://github.com/forinda)! - Styles for the virtual grid: a scrolling box of fixed-height rows of cells, a sticky header row, a focused cell outlined.

- [#725](https://github.com/forinda/clarusjs/pull/725) [`1470a44`](https://github.com/forinda/clarusjs/commit/1470a44dff62773f40290134ad0074dd1ea1fcc1) Thanks [@forinda](https://github.com/forinda)! - Above the on-screen keyboard: a bottom sheet sits on `--ui-keyboard-inset`, a side sheet stops above it, a modal dialog centres in the space left and toasts rise with it (0 without `keyboardInset()`, so nothing changes until it runs).

- [#725](https://github.com/forinda/clarusjs/pull/725) [`857f912`](https://github.com/forinda/clarusjs/commit/857f912b256116b2f7d61345542554dfe40076fb) Thanks [@forinda](https://github.com/forinda)! - Styles for the virtual list: a scrolling box of rows divided by lines, a focused row outlined inside it.

### Patch Changes

- Updated dependencies [[`be1ad90`](https://github.com/forinda/clarusjs/commit/be1ad90ad7339864b2db65ef9cdf7bbaf7b992b8), [`cd8cebf`](https://github.com/forinda/clarusjs/commit/cd8cebf2ce62c08a6b95afd3d452bc37169b3a9c), [`34a6c80`](https://github.com/forinda/clarusjs/commit/34a6c80fde7814e30520361dfc86e8c4e33d8284), [`cd0f84b`](https://github.com/forinda/clarusjs/commit/cd0f84b7e006fce80b0490bea4e3fb1168c65c86), [`b1481b5`](https://github.com/forinda/clarusjs/commit/b1481b5012e5da7a692d340e50566fa87f4e5a8a), [`edd74b7`](https://github.com/forinda/clarusjs/commit/edd74b7c3426e0720bb66af03d7c087b3aeed277), [`a68b830`](https://github.com/forinda/clarusjs/commit/a68b830e7dc67add9cbbfa90531b0c69a4c2d1a5), [`3ac8b12`](https://github.com/forinda/clarusjs/commit/3ac8b12df83d7a6853f593f04661a7ea468f3e17), [`80b8de7`](https://github.com/forinda/clarusjs/commit/80b8de79862e0cdd3d1c6d9c0f65d32b5af18e7a), [`0d333f5`](https://github.com/forinda/clarusjs/commit/0d333f531c5cad25a74d2cb0e0744ec408473c08), [`2b466e6`](https://github.com/forinda/clarusjs/commit/2b466e6806e62c155b56438f459c9737d93e8848), [`aa40446`](https://github.com/forinda/clarusjs/commit/aa4044687ac6e0faa5eb3b6cebad3cb9902abe32), [`33b0baa`](https://github.com/forinda/clarusjs/commit/33b0baa370343a252076b0adbf3747b874dadce4), [`d2a886e`](https://github.com/forinda/clarusjs/commit/d2a886ea0065727e0d2959611bc66b9447544bde), [`b2c4a13`](https://github.com/forinda/clarusjs/commit/b2c4a13c8e086e46a6c1b7dd652bd01ff2f3a5b1), [`b85b3cd`](https://github.com/forinda/clarusjs/commit/b85b3cd7bad2e6db47298502a82f72a6eccef478), [`243f9a4`](https://github.com/forinda/clarusjs/commit/243f9a48c50c7cb6a434f86fc93521fdf7ce50fb), [`b2b3439`](https://github.com/forinda/clarusjs/commit/b2b3439629fdcc3a46317794a7d6d7521948e514), [`9bca556`](https://github.com/forinda/clarusjs/commit/9bca556b6e4d001c3859082983e9e9f83783e811), [`1470a44`](https://github.com/forinda/clarusjs/commit/1470a44dff62773f40290134ad0074dd1ea1fcc1), [`857f912`](https://github.com/forinda/clarusjs/commit/857f912b256116b2f7d61345542554dfe40076fb)]:
  - @clarusjs/ui-primitives@0.4.0

## 0.4.0

### Minor Changes

- [#647](https://github.com/forinda/clarusjs/pull/647) [`5686dca`](https://github.com/forinda/clarusjs/commit/5686dca33f86eb38987aca6d513aa0666441dc13) Thanks [@forinda](https://github.com/forinda)! - Styles for `@clarusjs/editor`'s parts, each on its own: the field's box and editable, the toolbar and tools, suggestion lists, mentions, the placeholder, the count, Send and the attach button.

### Patch Changes

- Updated dependencies []:
  - @clarusjs/ui-primitives@0.3.1

## 0.3.0

### Minor Changes

- [#614](https://github.com/forinda/clarusjs/pull/614) [`60083b6`](https://github.com/forinda/clarusjs/commit/60083b67de9a5765050d5471eb8833ae4e3d99a3) Thanks [@forinda](https://github.com/forinda)! - Dialog backdrop variants: `data-backdrop="light" | "dark" | "blur" | "none"` on a dialog (and so on sheets and alert dialogs), read through two knobs, `--ui-backdrop-opacity` (0.45) and `--ui-backdrop-blur` (0px), which you can also set on `:root` for a site-wide default.

- [#631](https://github.com/forinda/clarusjs/pull/631) [`223bf01`](https://github.com/forinda/clarusjs/commit/223bf01c9ccb308e95a6bcb7ec3187a2e52a285a) Thanks [@forinda](https://github.com/forinda)! - Chip input: a field where each value typed becomes a chip (tags, email addresses). Enter or a comma adds, Backspace removes the last, × removes one; `[(values)]`, hidden inputs with `[name]`, and a cancelable `(change)`. `ui.css` styles it, and its chip and input rules are now a `chips` section shared with the combobox.

### Patch Changes

- [#620](https://github.com/forinda/clarusjs/pull/620) [`9c3d374`](https://github.com/forinda/clarusjs/commit/9c3d374f10ac25f44fcda8499164bfb439ec00e7) Thanks [@forinda](https://github.com/forinda)! - The token rules set `color-scheme` (light, and dark with the system or `data-theme="dark"`), so native controls (select popups, date pickers, scrollbars) follow the theme's mode.

- [#620](https://github.com/forinda/clarusjs/pull/620) [`f6ad653`](https://github.com/forinda/clarusjs/commit/f6ad6536c1203825cdd6c652f49c630bd3dbc9c8) Thanks [@forinda](https://github.com/forinda)! - A combobox shows one focus ring, on its box: the input inside no longer draws a second outline.

- [#574](https://github.com/forinda/clarusjs/pull/574) [`f7efc2e`](https://github.com/forinda/clarusjs/commit/f7efc2efa9b35a825b79b1b14e00dd07d1b3c36d) Thanks [@forinda](https://github.com/forinda)! - The READMEs point to ui.clarusjs.com, where the styled components to copy are.
- Updated dependencies [[`223bf01`](https://github.com/forinda/clarusjs/commit/223bf01c9ccb308e95a6bcb7ec3187a2e52a285a), [`e6c32e4`](https://github.com/forinda/clarusjs/commit/e6c32e4486075a27204747e79a0d432a643a5d0b), [`f7efc2e`](https://github.com/forinda/clarusjs/commit/f7efc2efa9b35a825b79b1b14e00dd07d1b3c36d)]:
  - @clarusjs/ui-primitives@0.3.0

## 0.2.0

### Minor Changes

- [#526](https://github.com/forinda/clarusjs/pull/526) [`fd89123`](https://github.com/forinda/clarusjs/commit/fd8912385cd5b6616545fb24076b6a088a51c44b) Thanks [@forinda](https://github.com/forinda)! - Chart colour tokens: `--ui-chart-1` to `--ui-chart-5`, five distinct series colours in light and dark, each at least 3:1 against `--ui-bg`.

- [#533](https://github.com/forinda/clarusjs/pull/533) [`6f6d757`](https://github.com/forinda/clarusjs/commit/6f6d757d5d58128be7d96579174ed4a7ad95c5e5) Thanks [@forinda](https://github.com/forinda)! - One size scale for controls: `--ui-control-sm`, `--ui-control-md` and `--ui-control-lg` (30, 36 and 44px at the default `--ui-space`, so Density scales them). Fields, selects, comboboxes and toggles take their height from it, and `data-size="sm"` or `"lg"` on a control or anything around it picks the size.

- [#515](https://github.com/forinda/clarusjs/pull/515) [`a232d46`](https://github.com/forinda/clarusjs/commit/a232d462ee4f1410040386b07a3967d01b11aaba) Thanks [@forinda](https://github.com/forinda)! - A spacing scale: `--ui-space` (4px) and its steps `--ui-space-1` to `--ui-space-12`. Every padding, margin and gap in `ui.css` is now a step of it (the same sizes as before at 4px), so one token makes the parts compact or roomy.

- [#509](https://github.com/forinda/clarusjs/pull/509) [`f0ecd5e`](https://github.com/forinda/clarusjs/commit/f0ecd5e364a0350610e4d32756b017dbeacd1326) Thanks [@forinda](https://github.com/forinda)! - Toasts have kinds and your own look. `toast(message, { type: 'success' | 'error' | 'info' | 'warning', icon: false })`: each toast carries `data-type`, a default icon for its kind (hidden from screen readers) and the kind in words for them ("Error:"). `<toast-region>` takes templates: `@slot('toast')` is the markup of every toast (one root element, which becomes the toast), `@slot('success')` and the other kinds override it for that kind; the region copies it per toast and fills `data-part="toast-message"` (as text), `toast-action`, `toast-close` and `toast-icon`. `@clarusjs/ui` tints each kind from `--ui-success`, `--ui-danger`, `--ui-warning` and `--ui-accent`.

- [#503](https://github.com/forinda/clarusjs/pull/503) [`312d157`](https://github.com/forinda/clarusjs/commit/312d157e3f9c9360a33b95d13e96c9a9ead11fd9) Thanks [@forinda](https://github.com/forinda)! - A `toggle` section styling `toggle`, `toggle-group` and `toggle-item` (pressed is tinted; a group joins its items into one row). A `toast` section: messages stacked at the bottom-right, each a card with its action and a close. A `sidebar` section: inline with its own surface on wide screens, hidden when collapsed (its `data-state` or `data-sidebar` on `<html>`), a panel from the left on phones.

- [#503](https://github.com/forinda/clarusjs/pull/503) [`05270e1`](https://github.com/forinda/clarusjs/commit/05270e1ddadf4bd1e52feebd0839457e4a2c9b5e) Thanks [@forinda](https://github.com/forinda)! - A `sheet` section: a dialog with `data-side="left|right|top|bottom"` sits against that side of the screen and slides in (no motion under reduced motion). The dialog now takes its text colour from `--ui-card-fg` (a duplicate `color` overrode it).

- [#493](https://github.com/forinda/clarusjs/pull/493) [`1a79aa8`](https://github.com/forinda/clarusjs/commit/1a79aa8fd2a8a54881d01789074229f8501cd5b9) Thanks [@forinda](https://github.com/forinda)! - 23 more `--ui-` tokens, matching shadcn's roles (34 in all): `--ui-card`/`-fg`, `--ui-popover`/`-fg`, `--ui-secondary`/`-fg`, `--ui-muted-bg`, `--ui-accent-soft-fg`, `--ui-danger-fg`, `--ui-input`, `--ui-ring`, `--ui-sidebar` (with `-fg`, `-accent`, `-accent-fg`, `-border`), `--ui-success`/`-fg`, `--ui-warning`/`-fg`, `--ui-font-heading`, `--ui-font-mono` and `--ui-font-size`, each with light and dark values. Their defaults equal what the parts look like today, so nothing changes until you set them.

  `ui.css`'s rules now sit in `@layer components` (the tokens stay unlayered), so Tailwind's utilities and any CSS you write outside a layer override them; they were already zero-specificity (`:where()`). It starts with `@layer theme, base, components, utilities;` (Tailwind's order), so its components rank above a Tailwind preflight whichever stylesheet loads first; without Tailwind the statement changes nothing.

### Patch Changes

- [#536](https://github.com/forinda/clarusjs/pull/536) [`0e53db9`](https://github.com/forinda/clarusjs/commit/0e53db9907a52c896809f9bbd90cba13adf37b4b) Thanks [@forinda](https://github.com/forinda)! - A combobox option that's already picked shows a check at its end in the list, as well as being bold (screen readers already heard `aria-selected`).

- [#536](https://github.com/forinda/clarusjs/pull/536) [`0e53db9`](https://github.com/forinda/clarusjs/commit/0e53db9907a52c896809f9bbd90cba13adf37b4b) Thanks [@forinda](https://github.com/forinda)! - A disabled field, select or combobox control looks disabled (dimmed, with a not-allowed cursor).

- [#556](https://github.com/forinda/clarusjs/pull/556) [`73bf92d`](https://github.com/forinda/clarusjs/commit/73bf92d6cd771c1ee51c8be459f7a5d234567fd1) Thanks [@forinda](https://github.com/forinda)! - Toasts: the icon and buttons line up on the message's first line, so a long message wraps under them (long words too) instead of the toast centring everything on it; the default info icon is a circled "i" (it was a dot and a stroke).

- [#493](https://github.com/forinda/clarusjs/pull/493) [`88f46d5`](https://github.com/forinda/clarusjs/commit/88f46d5c50055a80fa9d61780cc08261027adcf6) Thanks [@forinda](https://github.com/forinda)! - `ui.css` marks each part's rules with `/* part: name */` … `/* end part */` comments (no rule changes), so ui.clarusjs.com's copyable components can carry exactly the same rules, checked by a test.
- Updated dependencies [[`2ba72a9`](https://github.com/forinda/clarusjs/commit/2ba72a9a1800abf3e10cab399c0feeda14b45d12), [`2cb2c58`](https://github.com/forinda/clarusjs/commit/2cb2c5812318916cd72a5da13668f684418f83fa), [`312d157`](https://github.com/forinda/clarusjs/commit/312d157e3f9c9360a33b95d13e96c9a9ead11fd9), [`2aebdca`](https://github.com/forinda/clarusjs/commit/2aebdcab809fa03210bd6e1bcb3e12fcbc91a771), [`73bf92d`](https://github.com/forinda/clarusjs/commit/73bf92d6cd771c1ee51c8be459f7a5d234567fd1), [`8af4554`](https://github.com/forinda/clarusjs/commit/8af455488dece63dddddfdee29435b14856880eb), [`f0ecd5e`](https://github.com/forinda/clarusjs/commit/f0ecd5e364a0350610e4d32756b017dbeacd1326)]:
  - @clarusjs/ui-primitives@0.2.0

## 0.1.0

### Minor Changes

- [#489](https://github.com/forinda/clarusjs/pull/489) [`ebf0596`](https://github.com/forinda/clarusjs/commit/ebf0596c69ba02e05e2ecc1139147a6b5e4ada5a) Thanks [@forinda](https://github.com/forinda)! - Menu ([#465](https://github.com/forinda/clarusjs/issues/465)): `menu.tscl` (a small island) with `menu-trigger.tscl`, `menu-list.tscl` and `menu-item.tscl` (no script). The list is a popover opened by its trigger, so opening, closing, Escape and a click outside come from the browser; the menu moves focus in on open, keeps `aria-expanded` in step, adds arrow keys, Home, End and typeahead, and sends `(select)` with the item's value (cancellable). `@clarusjs/ui` styles them.

- [#487](https://github.com/forinda/clarusjs/pull/487) [`ec4cb9e`](https://github.com/forinda/clarusjs/commit/ec4cb9e8e9d534ee0ebfc04bc21d39d0a17b30e7) Thanks [@forinda](https://github.com/forinda)! - Radio group ([#465](https://github.com/forinda/clarusjs/issues/465)): `radio-group.tscl` (a small island) with `radio.tscl` (no script: it reads the group's name and value from context, so the server writes which one is checked). Native radios in a fieldset: arrow keys, one Tab stop and form submission from the browser. `[(value)]` binds the value and `(change)` can be cancelled. `@clarusjs/ui` styles them.

- [#481](https://github.com/forinda/clarusjs/pull/481) [`aac32f7`](https://github.com/forinda/clarusjs/commit/aac32f77c8518cb553dba517b05c9ca21a2737e0) Thanks [@forinda](https://github.com/forinda)! - Tabs ([#465](https://github.com/forinda/clarusjs/issues/465)), Radix-shaped: `tabs.tscl` (a small island) with `tab-list.tscl`, `tab.tscl` and `tab-panel.tscl`, which read the selection from context and ship nothing, so the server writes every ARIA attribute and `hidden`. Arrow keys, Home and End select; `[(value)]` binds the selected value and `(change)` can be cancelled. `@clarusjs/ui` styles them.

- [#488](https://github.com/forinda/clarusjs/pull/488) [`5ddef98`](https://github.com/forinda/clarusjs/commit/5ddef98f24fb0b3d7c992300d746edfe6a665a15) Thanks [@forinda](https://github.com/forinda)! - Tooltip ([#465](https://github.com/forinda/clarusjs/issues/465)): `tooltip.tscl` (a hint popover, `popover="hint"`, anchored to its trigger) and `tooltip-trigger.tscl` (a button described by it). Browsers with interest invokers (`interestfor`) show and hide it themselves; elsewhere the trigger, a small island, does: on hover after a short delay, on focus, kept open while the pointer is on it, closed on Escape, blur or leaving. `@clarusjs/ui` styles it.

- [#474](https://github.com/forinda/clarusjs/pull/474) [`fa6df8f`](https://github.com/forinda/clarusjs/commit/fa6df8fafa574bb9c5d7736df1caedd3d02b01c7) Thanks [@forinda](https://github.com/forinda)! - `@clarusjs/ui` ([#467](https://github.com/forinda/clarusjs/issues/467)), a new package: one stylesheet (`@import '@clarusjs/ui/ui.css'`) for `@clarusjs/ui-primitives`' parts, over their `data-part` names and state attributes. Design tokens (`--ui-accent`, `--ui-radius`, `--ui-font`…) with dark values by `prefers-color-scheme` or `data-theme`; every selector in `:where()`, so your CSS always wins; a visible focus ring, invalid fields marked by border, and no transitions with reduced motion. CSS only.

### Patch Changes

- Updated dependencies [[`6d54f6f`](https://github.com/forinda/clarusjs/commit/6d54f6f1e610b5449a7caeb68ed50767dede92a7), [`b02ebc8`](https://github.com/forinda/clarusjs/commit/b02ebc83e348a81cd71e1e437902ec43bb71ad66), [`57a0b91`](https://github.com/forinda/clarusjs/commit/57a0b91c53294ec5986a6b5e141a731397025769), [`e61e09c`](https://github.com/forinda/clarusjs/commit/e61e09c6e2cece2d8a051f095afd075e1788e042), [`ebf0596`](https://github.com/forinda/clarusjs/commit/ebf0596c69ba02e05e2ecc1139147a6b5e4ada5a), [`ec4cb9e`](https://github.com/forinda/clarusjs/commit/ec4cb9e8e9d534ee0ebfc04bc21d39d0a17b30e7), [`5a8fe18`](https://github.com/forinda/clarusjs/commit/5a8fe1846f9663d0c1fbb9494e458de1a113e1d3), [`aac32f7`](https://github.com/forinda/clarusjs/commit/aac32f77c8518cb553dba517b05c9ca21a2737e0), [`5ddef98`](https://github.com/forinda/clarusjs/commit/5ddef98f24fb0b3d7c992300d746edfe6a665a15), [`a8ea351`](https://github.com/forinda/clarusjs/commit/a8ea3512a4807e3398b01b4747fc027d29222976)]:
  - @clarusjs/ui-primitives@0.1.0
