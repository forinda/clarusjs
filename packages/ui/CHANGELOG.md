# @clarusjs/ui

## 0.10.2

### Patch Changes

- [#2255](https://github.com/forinda/clarusjs/pull/2255) [`b49bb5a`](https://github.com/forinda/clarusjs/commit/b49bb5a27a7715a92df8e55d34f91e86f75b1216) Thanks [@forinda](https://github.com/forinda)! - Each package but `clarusjs` says in its README that it stays 0.x on purpose, outside clarusjs's 1.0 promise, as the stability page lists them ([#2196](https://github.com/forinda/clarusjs/issues/2196)).
- Updated dependencies [[`b0febdf`](https://github.com/forinda/clarusjs/commit/b0febdf9e4984168bde8d6d7c372859ad40382c8), [`0d8c953`](https://github.com/forinda/clarusjs/commit/0d8c9535c2e982f0a4be73a7dae1597748c4ad49), [`b49bb5a`](https://github.com/forinda/clarusjs/commit/b49bb5a27a7715a92df8e55d34f91e86f75b1216), [`69b1224`](https://github.com/forinda/clarusjs/commit/69b12240938762c72dd18936a5acf2f77cd90f90), [`8357ff2`](https://github.com/forinda/clarusjs/commit/8357ff235c335e0a9037ab39e11a7fa5521e7440), [`b49bb5a`](https://github.com/forinda/clarusjs/commit/b49bb5a27a7715a92df8e55d34f91e86f75b1216), [`102faf3`](https://github.com/forinda/clarusjs/commit/102faf389e413a70aef13cb833d199bed331f824)]:
  - @clarusjs/ui-primitives@0.12.0

## 0.10.1

### Patch Changes

- [#2080](https://github.com/forinda/clarusjs/pull/2080) [`362df61`](https://github.com/forinda/clarusjs/commit/362df61effe686f2270c0059c2f27bcb91b3f217) Thanks [@forinda](https://github.com/forinda)! - The highlighted option of a combobox, listbox or autocomplete (`[data-part='option'][data-highlighted]`) and the editor's selected suggestion get a focus ring, inset inside the list, besides their tint: they are where focus is (`aria-activedescendant`), and the tint alone was 1.19:1 against the popover in light, 1.07:1 in dark ([#2038](https://github.com/forinda/clarusjs/issues/2038), WCAG 2.4.7 and 1.4.11).
- Updated dependencies [[`04a6a07`](https://github.com/forinda/clarusjs/commit/04a6a0724d8d91aa90a9269e770be4bc7a7f92c8), [`8fceef5`](https://github.com/forinda/clarusjs/commit/8fceef5b0ca51e091ef7c1a429452bb88ee634e9), [`4aa8a26`](https://github.com/forinda/clarusjs/commit/4aa8a26ace156357183f58e1138e7bfa4e820d6b), [`713d9dd`](https://github.com/forinda/clarusjs/commit/713d9dda5ffe4725a3d470a8022faa8391038b1a), [`183c146`](https://github.com/forinda/clarusjs/commit/183c146be0e376fe0b416c47faea7d1313dddc9d), [`2b9e44e`](https://github.com/forinda/clarusjs/commit/2b9e44e4c4a5e25ca90bf3c1c1fcd27fe5e51adf), [`a0c3a67`](https://github.com/forinda/clarusjs/commit/a0c3a67c8a5d0a1436ecc07772c76d5408e1ae7c), [`1d6ad16`](https://github.com/forinda/clarusjs/commit/1d6ad16d63c51f9cb3ed4b6189e601b50377480b)]:
  - @clarusjs/ui-primitives@0.11.4

## 0.10.0

### Minor Changes

- [#1837](https://github.com/forinda/clarusjs/pull/1837) [`7e69bb8`](https://github.com/forinda/clarusjs/commit/7e69bb8a1cf20f5d945ce061962a652581986a89) Thanks [@forinda](https://github.com/forinda)! - Motion in `ui.css` runs on the compositor ([#911](https://github.com/forinda/clarusjs/issues/911), [#910](https://github.com/forinda/clarusjs/issues/910)):

  - The tabs and navigation-menu indicators are 1px bars scaled to the tab's or trigger's width, so they slide and grow with `transform` instead of animating `width`. The primitives set a unitless `--ui-tab-scale` and `--ui-nav-indicator-scale` next to the px `--ui-tab-w` and `--ui-nav-indicator-width`, which stay.
  - The switch thumb travels by `translate` instead of animating `inset-inline-start`.

  **Behaviour change:** under `prefers-reduced-motion: reduce`, parts keep their opacity and colour fades, shortened to `--ui-duration-fast`. Movement (transforms, translate, scale, sizes) still happens at once. Before, every transition was turned off.

### Patch Changes

- [#1846](https://github.com/forinda/clarusjs/pull/1846) [`32b7143`](https://github.com/forinda/clarusjs/commit/32b7143f1603b86966be23d105fd113a10ad40a7) Thanks [@forinda](https://github.com/forinda)! - An accordion panel is a flow-root, so its content's margins stay inside it: in an exclusive group, the swap (one item closing as another opens) no longer ends with a jump by that margin.

- [#1837](https://github.com/forinda/clarusjs/pull/1837) [`8dc6e40`](https://github.com/forinda/clarusjs/commit/8dc6e40b4ba62445de5a8384109cb9fdb0d29db5) Thanks [@forinda](https://github.com/forinda)! - Right-to-left rules (a menu's submenu arrow, the tree's disclosure arrows, the sidebar's current-page bar) now apply in a built site. `:dir(rtl)` was rewritten by Vite 8's CSS minifier (Lightning CSS) into a `:lang()` list that a `dir="rtl"` attribute never matches. The rules now go by the `dir` attribute, still at zero weight.
- Updated dependencies [[`7e69bb8`](https://github.com/forinda/clarusjs/commit/7e69bb8a1cf20f5d945ce061962a652581986a89)]:
  - @clarusjs/ui-primitives@0.11.0

## 0.9.1

### Patch Changes

- Updated dependencies [[`336cb5c`](https://github.com/forinda/clarusjs/commit/336cb5c5b00d2d06e21bf15a0672e6ec2af482de), [`40222f2`](https://github.com/forinda/clarusjs/commit/40222f2eb10125acf60a4a0e66680028fb56c30f)]:
  - @clarusjs/ui-primitives@0.10.0

## 0.9.0

### Minor Changes

- [#1804](https://github.com/forinda/clarusjs/pull/1804) [`a504c77`](https://github.com/forinda/clarusjs/commit/a504c77a13cd9b6e4f2dcee719709123cc6788f3) Thanks [@forinda](https://github.com/forinda)! - Sortable list rows show they can be dragged: a grip of dots before the text, a hover state (a darker edge and a shade), and a picked-up row that lifts a little with an accent edge. The hover shade, the lift, the shadow and the drop line ease in (150 ms), and nothing eases under reduced motion.

## 0.8.1

### Patch Changes

- Updated dependencies [[`cb3ac08`](https://github.com/forinda/clarusjs/commit/cb3ac0897693090f9c0b2e2097306d2179f1060e), [`913a587`](https://github.com/forinda/clarusjs/commit/913a58791363e571bdc9498fc2b9489994aba61e)]:
  - @clarusjs/ui-primitives@0.9.0

## 0.8.0

### Minor Changes

- [#1774](https://github.com/forinda/clarusjs/pull/1774) [`7ecc57c`](https://github.com/forinda/clarusjs/commit/7ecc57c3bb80e991feffda6e85c60c883742908d) Thanks [@forinda](https://github.com/forinda)! - New: a required field marks its label. A field or select whose control has `required` or `aria-required="true"` shows a `*` after its label, in the new `--ui-required` token (the danger colour unless you set it). The marker is decoration with no spoken text: the control's own required state is what assistive tech announces ([#1760](https://github.com/forinda/clarusjs/issues/1760)).

- [#1778](https://github.com/forinda/clarusjs/pull/1778) [`31e7d30`](https://github.com/forinda/clarusjs/commit/31e7d300a4693dc6a0dbbbeeef5f53f87af772fa) Thanks [@forinda](https://github.com/forinda)! - `<field>` takes a prefix and a suffix ([#1253](https://github.com/forinda/clarusjs/issues/1253)): fill its `prefix` or `suffix` slot (a currency sign, a unit, a Show button) and it sits right before or after the control; a click on one that is text focuses the control. `control="textarea"` makes the control a `<textarea>`, with the same ids, description and error wiring, and `[rows]`. A field with neither renders what it did. `@clarusjs/ui` lays a prefix or suffix out in a row with the control, joined into one box.

- [#1778](https://github.com/forinda/clarusjs/pull/1778) [`ea8ebfe`](https://github.com/forinda/clarusjs/commit/ea8ebfe4f2da10fbf22cfca6c0fc0c7923a88c58) Thanks [@forinda](https://github.com/forinda)! - Toasts that load and change in place ([#1257](https://github.com/forinda/clarusjs/issues/1257)): `type: 'loading'` stays until it changes (its icon turns in `@clarusjs/ui`, still under reduced motion), `updateToast(id, changes)` changes a toast's message, type and action on the same element (focus kept) and starts its timer again, and `toast.promise(promise, { loading, success, error })` does that for a promise. `createToaster(name)` is a queue of its own, shown by `<toast-region toaster="name">`; the default region doesn't show it. `<toast-region>` takes a `loading` template slot. Calls that worked before work as they did.

- [#1780](https://github.com/forinda/clarusjs/pull/1780) [`a3ed604`](https://github.com/forinda/clarusjs/commit/a3ed6040b137067c4cffbf910488175a06f37e8b) Thanks [@forinda](https://github.com/forinda)! - New: `tree(el, { onSelect, onToggle })` in `@clarusjs/ui-primitives/tree.js`, for a `role="tree"` with WAI-ARIA's tree keys. It sets each item's `aria-level`, hides the groups of closed items, and gives the tree one Tab stop. ↓ ↑ Home End move through the items in view. → opens an item or goes to its first child, and ← closes it or goes to its parent (both mirrored right to left). A letter jumps to the next item starting with it, and Enter, Space or a click selects an item. `@clarusjs/ui` styles it: indented groups, a chevron that turns, a ringed row in focus, a tinted, bold selected row, and Highlight in forced colours ([#1218](https://github.com/forinda/clarusjs/issues/1218)).

- [#1780](https://github.com/forinda/clarusjs/pull/1780) [`d8bb3cc`](https://github.com/forinda/clarusjs/commit/d8bb3cc99f8f2de623a4a67f627576a5d08c7399) Thanks [@forinda](https://github.com/forinda)! - New tokens: `--ui-text-3xl` and `--ui-text-4xl` are display steps by `--ui-display-ratio`. It defaults to `--ui-type-ratio`; a marketing page can raise it without changing the UI's steps. `--ui-tracking-normal` (-0.01em, for headings) and `--ui-tracking-tight` (-0.02em, for display sizes) are letter-spacing that tightens as text grows ([#1206](https://github.com/forinda/clarusjs/issues/1206)).

### Patch Changes

- [#1774](https://github.com/forinda/clarusjs/pull/1774) [`4300302`](https://github.com/forinda/clarusjs/commit/4300302d22869769b3bf0246f3172c49d917e84f) Thanks [@forinda](https://github.com/forinda)! - In a form with the forms engine, `field.tscl` needs no `[error]`: it has a message box the engine fills (with `aria-invalid` and `aria-describedby`), styled like the field's error, so the engine is the one source of a field's error.
- Updated dependencies [[`4300302`](https://github.com/forinda/clarusjs/commit/4300302d22869769b3bf0246f3172c49d917e84f), [`f124660`](https://github.com/forinda/clarusjs/commit/f124660f8b504841a9b078c80387054a8a67af80), [`31e7d30`](https://github.com/forinda/clarusjs/commit/31e7d300a4693dc6a0dbbbeeef5f53f87af772fa), [`abc9be0`](https://github.com/forinda/clarusjs/commit/abc9be0c6681b19b4574da68c84b96c3040be43d), [`b5c8490`](https://github.com/forinda/clarusjs/commit/b5c84903c10decd27e54c7557255210f04f92ab1), [`77f4357`](https://github.com/forinda/clarusjs/commit/77f4357ab57a71f7bbc40a7b63400881be503d4b), [`f06bfbb`](https://github.com/forinda/clarusjs/commit/f06bfbb9efff96970c4bee0168ee6735085caebc), [`e2df1ea`](https://github.com/forinda/clarusjs/commit/e2df1eafad78d9bbae9cc206c9458b9bcc6b89ad), [`36bfb06`](https://github.com/forinda/clarusjs/commit/36bfb063945066b6b347aa0bcc8bdf145a446ad3), [`465dc34`](https://github.com/forinda/clarusjs/commit/465dc346d0481be9bf4fcfe58d49821a4f92d726), [`ea8ebfe`](https://github.com/forinda/clarusjs/commit/ea8ebfe4f2da10fbf22cfca6c0fc0c7923a88c58), [`9b51fb6`](https://github.com/forinda/clarusjs/commit/9b51fb6ce2b8613e86034e76970dfcd6ff989ffa), [`fc3136e`](https://github.com/forinda/clarusjs/commit/fc3136e6ced0dc31b94b604bf7277d8e7dfbe419), [`a3ed604`](https://github.com/forinda/clarusjs/commit/a3ed6040b137067c4cffbf910488175a06f37e8b)]:
  - @clarusjs/ui-primitives@0.8.0

## 0.7.5

### Patch Changes

- [#1710](https://github.com/forinda/clarusjs/pull/1710) [`dd31028`](https://github.com/forinda/clarusjs/commit/dd31028506d845eb04a27e00945a306eb4e24ba1) Thanks [@forinda](https://github.com/forinda)! - A sheet's `data-part="sheet-handle"` has a hit area larger than its 40 × 4 px bar (72 × 28 px, transparent), so a finger can take it to drag the sheet.

- [#1710](https://github.com/forinda/clarusjs/pull/1710) [`62115b1`](https://github.com/forinda/clarusjs/commit/62115b1d3f598aaabdb3d33d17f7ee39b6628e33) Thanks [@forinda](https://github.com/forinda)! - A bottom or top sheet with `swipeToClose()` scrolls by touch again: `touch-action: pan-x` on the sheet stopped a finger scrolling its content. The sheet keeps the browser's touch handling, and its `data-part="sheet-handle"` takes the drag on touch (a mouse still drags it from anywhere).

- [#1710](https://github.com/forinda/clarusjs/pull/1710) [`2ae0e9e`](https://github.com/forinda/clarusjs/commit/2ae0e9ead9758fdad6fad6ba327fa41b0c164851) Thanks [@forinda](https://github.com/forinda)! - One state attribute for the parts that open and close in JavaScript: `enter()` / `exit()` (and so toasts), the combobox, autocomplete and navigation menu roots write `data-state="open"` or `"closed"`. `data-open` and `data-closed` are still written, as aliases, until the next minor: move selectors on them to `[data-state='open']`. `@clarusjs/ui`'s navigation menu indicator now keys on `data-state`.
- Updated dependencies [[`4013756`](https://github.com/forinda/clarusjs/commit/4013756b13ae9cebd1a4e109bf1f7940198c0fd5), [`cbbbe08`](https://github.com/forinda/clarusjs/commit/cbbbe0841cfef4204a1e9029dfd5a277bcf01737), [`2ae0e9e`](https://github.com/forinda/clarusjs/commit/2ae0e9ead9758fdad6fad6ba327fa41b0c164851)]:
  - @clarusjs/ui-primitives@0.7.0

## 0.7.4

### Patch Changes

- Updated dependencies [[`e118e10`](https://github.com/forinda/clarusjs/commit/e118e10c19b83643f67c6cf4a8bc664f1f1d151c)]:
  - @clarusjs/ui-primitives@0.6.0

## 0.7.3

### Patch Changes

- [#1674](https://github.com/forinda/clarusjs/pull/1674) [`64cd249`](https://github.com/forinda/clarusjs/commit/64cd2492115833605a8e230cadf0b417626850b2) Thanks [@forinda](https://github.com/forinda)! - README fixes: @clarusjs/ui lists the spacing steps that exist, says `--ui-raised` and `--ui-overlay` are fixed per theme, and shows an accent override that also works in dark mode; @clarusjs/editor shows posting the composer with a form (`[name]`) and narrows the form values before `validate()`.

- [#1674](https://github.com/forinda/clarusjs/pull/1674) [`1169873`](https://github.com/forinda/clarusjs/commit/1169873ae92b6defb0bd8699f8c078c24a1d1316) Thanks [@forinda](https://github.com/forinda)! - The READMEs are laid out for reading: the clarusjs logo, links and a screenshot up top, then install and a first example, then a section per topic, tokens and parts in tables with their defaults, and code blocks for what you copy.
- Updated dependencies [[`7e5ee60`](https://github.com/forinda/clarusjs/commit/7e5ee6052d03c1d192491717c57071dffb130f7a), [`2d2e9c8`](https://github.com/forinda/clarusjs/commit/2d2e9c8401794b9278056b703a5ef66ce76323f7), [`63a4386`](https://github.com/forinda/clarusjs/commit/63a4386d4a3bb4bbd14a2cb3a00e28c4500044fb)]:
  - @clarusjs/ui-primitives@0.5.7

## 0.7.2

### Patch Changes

- [#1590](https://github.com/forinda/clarusjs/pull/1590) [`41c796c`](https://github.com/forinda/clarusjs/commit/41c796c339f60ce84908e57a2d98969e12ad6004) Thanks [@forinda](https://github.com/forinda)! - Under reduced motion the tabs' indicator, the switch's thumb and the editor's toggle arrow move at once ([#1590](https://github.com/forinda/clarusjs/issues/1590) review): `ui.css`'s reduced-motion rule reaches parts and their descendants but not their `::before` or `::after`, so each of these stops its own transition.

- [#1590](https://github.com/forinda/clarusjs/pull/1590) [`c966afa`](https://github.com/forinda/clarusjs/commit/c966afae56558155168ebb067d777daa0a048be5) Thanks [@forinda](https://github.com/forinda)! - Tabs have a sliding indicator ([#910](https://github.com/forinda/clarusjs/issues/910)). Once attached, the tabs island writes the selected tab's place on the tab list (`--ui-tab-x`, `--ui-tab-w`, and `data-indicator`), kept up to date as the tabs or the list resize, and `ui.css` draws one bar under it, the list's `::after`, that slides to the next selected tab. Before the island attaches, the selected tab's own underline shows as before; custom styles on `[aria-selected='true']` keep working. Under reduced motion it moves at once.

- [#1590](https://github.com/forinda/clarusjs/pull/1590) [`ac61da3`](https://github.com/forinda/clarusjs/commit/ac61da3d6d92aa79e539d3cad6ed775048f94615) Thanks [@forinda](https://github.com/forinda)! - Toasts move ([#910](https://github.com/forinda/clarusjs/issues/910)). The toast region now lets a dismissed toast leave with `exit()` (`data-closed` and `data-ending-style`, inert meanwhile, focus moving to a toast that stays) before removing it, and `ui.css` fades a new toast up and fades and collapses a leaving one, so the toasts around it slide into its place instead of jumping. Under reduced motion they come and go at once. While dragged (`data-swiping`), a toast has no `transform` transition, so it follows the pointer; it snaps back with one when let go.
- Updated dependencies [[`c966afa`](https://github.com/forinda/clarusjs/commit/c966afae56558155168ebb067d777daa0a048be5), [`ac61da3`](https://github.com/forinda/clarusjs/commit/ac61da3d6d92aa79e539d3cad6ed775048f94615)]:
  - @clarusjs/ui-primitives@0.5.3

## 0.7.1

### Patch Changes

- [#1418](https://github.com/forinda/clarusjs/pull/1418) [`de96aac`](https://github.com/forinda/clarusjs/commit/de96aac309c8219d9da345bb75dcf3abcdc5f95e) Thanks [@forinda](https://github.com/forinda)! - A bubble menu ([#1151](https://github.com/forinda/clarusjs/issues/1151)): `bubble(el, { editor, show })` (`@clarusjs/editor/bubble`) and the `<editor-bubble field>` part float an element above the selection, placed by ui-primitives' `position()` (flipping below), while `show(state)` holds (by default a non-empty selection) and the editor or the bubble has focus. Escape hides it until the selection changes, it hides while the pointer drags, and a press inside keeps the selection unless it's on a field. `@clarusjs/ui` styles it as a panel.

- [#1418](https://github.com/forinda/clarusjs/pull/1418) [`1b63f65`](https://github.com/forinda/clarusjs/commit/1b63f65c2ea806a93380e6535a977cbd14c245bb) Thanks [@forinda](https://github.com/forinda)! - `moveBlocks({ handle, onHandle })` ([#1187](https://github.com/forinda/clarusjs/issues/1187)): `moveBlockUp` and `moveBlockDown` (Alt+Shift+↑/↓) move the top-level block with the caret, one undo step each, the caret staying in it. With `handle`, a labelled button beside the block under the pointer (or the caret's, focused) drags it through ProseMirror's drag and drop, and a click calls `onHandle(pos, view)`. `@clarusjs/ui`'s editor part places and reveals the handle.

- [#1418](https://github.com/forinda/clarusjs/pull/1418) [`77ca586`](https://github.com/forinda/clarusjs/commit/77ca586a8605c590ff8cf4d66156a492753b6ef7) Thanks [@forinda](https://github.com/forinda)! - Toggle and callout blocks ([#1186](https://github.com/forinda/clarusjs/issues/1186)), each opt-in. `toggle`: `<div data-toggle="open|closed">`, its open state an attribute; `toggle` wraps the selected blocks, `fold` (Mod-Alt-Enter) opens or closes one, and in the browser a chevron button (`data-part="toggle-button"`, `aria-expanded`) does too. `callout({ emoji, pick })`: `<aside data-callout>`, made by `! ` or the `callout` command; its emoji is a labelled button calling `pick(current, set, button)`. `@clarusjs/ui`'s editor part folds a closed toggle (with or without JavaScript) and styles both buttons.

- [#1418](https://github.com/forinda/clarusjs/pull/1418) [`dd3b777`](https://github.com/forinda/clarusjs/commit/dd3b777c22a119609a582f2f9d84f2cff91f4f6e) Thanks [@forinda](https://github.com/forinda)! - `ghostText({ suggest, delay })` ([#1146](https://github.com/forinda/clarusjs/issues/1146)): after a pause, `suggest(before, signal)`'s continuation (a promise or an async iterable of chunks) shows at the caret as `data-part="ghost"`, never in the value, with an `aria-describedby` hint. Tab (`acceptGhost`) inserts it, Escape (`dismissGhost`), typing, moving or composing dismisses it and aborts the request; a plugin added with `addPlugin` (an open suggestion list) sees Tab first. `@clarusjs/ui` shows it muted.

- [#1409](https://github.com/forinda/clarusjs/pull/1409) [`7ac60d8`](https://github.com/forinda/clarusjs/commit/7ac60d887a05b8aa7c4d294c0e2b311263c7e94b) Thanks [@forinda](https://github.com/forinda)! - One focus ring per focus. A box around a text entry (a combobox's or chip input's control, a number field's group, a date's or time's segments, the editor) drew its ring through `:focus-within`, while the shared rule ringed the entry inside it too, so two rings nested. The box now rings only while its entry has focus (`:has(… :focus-visible)`) and the entry draws none. A button inside the box, such as a chip's remove button or a number field's step button, rings itself and the box doesn't. The entries are left out within the shared rule itself, so a second copy of it loaded later can't bring their ring back. Mark your own box `data-focus-box` for the same behaviour: an input, textarea or editor inside it leaves the ring to the box. The registry's input group and chat composer do this.

- [#1418](https://github.com/forinda/clarusjs/pull/1418) [`a304573`](https://github.com/forinda/clarusjs/commit/a304573fbd94ac2b783d6a4729337a737ceeb4b9) Thanks [@forinda](https://github.com/forinda)! - Pending changes ([#1147](https://github.com/forinda/clarusjs/issues/1147)): with the `pendingChanges` extension, `propose(editor, range, source)` shows a proposed replacement (text, or a stream of chunks re-rendering as it comes) as a word diff, `data-part="diff-delete"` and `"diff-insert"` decorations, the editor read-only (and focusable) meanwhile. `accept()` (Mod-Enter) replaces the range in one undo step, the value changing only then; `reject()` (Escape) restores the selection. `wordDiff()` is exported. `@clarusjs/ui` strikes deletions and underlines insertions.

- [#1420](https://github.com/forinda/clarusjs/pull/1420) [`dc32ec4`](https://github.com/forinda/clarusjs/commit/dc32ec4da4f416277f28dd2fef3153ad2458da44) Thanks [@forinda](https://github.com/forinda)! - A select draws its own arrow: a small caret in `--ui-muted`, inset from the right as its text is from the left, with room kept for it (`appearance: none`, two gradient halves, so no image and it follows the theme). The browser's arrow was a heavy black triangle against the right edge, out of balance with the text. Forced colours keep the system's arrow.

- [#1418](https://github.com/forinda/clarusjs/pull/1418) [`1ea3ceb`](https://github.com/forinda/clarusjs/commit/1ea3cebcd2b56950aff3599020e5afca4f38c0f0) Thanks [@forinda](https://github.com/forinda)! - Suggestion options hold more than a label ([#1145](https://github.com/forinda/clarusjs/issues/1145)): `suggestion({ render(item, li) })` fills each option (the behaviour keeps its id, role and `aria-selected`), and by default an item's `hint` shows as `data-part="suggestion-hint"` and items with the same `group` come under a `data-part="suggestion-group"` heading (`role="presentation"`). `<editor-suggestions>` passes `hint` and `group` on from its commands and search answers.
  `@clarusjs/ui` styles the hint and the group heading.

- [#1418](https://github.com/forinda/clarusjs/pull/1418) [`6eef398`](https://github.com/forinda/clarusjs/commit/6eef3983f66600520620be101a40e2fef5d2d022) Thanks [@forinda](https://github.com/forinda)! - Toolbar overflow ([#1150](https://github.com/forinda/clarusjs/issues/1150)): `toolbar(el, { editor, overflow: { label } })`, or `<editor-toolbar overflow="More">`, hides the buttons past the toolbar's width, last first, into a More menu (`data-part="tool-more"` and `"tool-menu"`, `role="menu"` of `menuitemcheckbox`es) running the same commands with the same pressed and disabled state. Widths are measured with a ResizeObserver and kept while hidden; a separator goes with the button after it; roving focus skips hidden buttons. `@clarusjs/ui` styles the button and menu and keeps such a toolbar on one row.

- [#1584](https://github.com/forinda/clarusjs/pull/1584) [`0629225`](https://github.com/forinda/clarusjs/commit/06292252144976eeb46e48af07cbbc1ce9b36951) Thanks [@forinda](https://github.com/forinda)! - Overlays open and close with CSS only ([#863](https://github.com/forinda/clarusjs/issues/863), [#910](https://github.com/forinda/clarusjs/issues/910)): dialogs and their backdrop, popovers, menus, tooltips, preview cards and a combobox's or autocomplete's list fade and scale in and out (`@starting-style`, `display`/`overlay` allow-discrete, 150 ms, the same from any side), a sheet slides out as it slides in (a `translate` transition in place of the enter-only animation), and an accordion item opens and closes to its height (`::details-content`, `interpolate-size`). No JavaScript; none of it under reduced motion, which now covers `::backdrop` and `::details-content` too. Where a browser lacks `overlay` or `::details-content`, the exit or the height change is instant, as before.

- [#1585](https://github.com/forinda/clarusjs/pull/1585) [`cb472fe`](https://github.com/forinda/clarusjs/commit/cb472fecfe6783f26d049ccbf3f077e41ab6c7b9) Thanks [@forinda](https://github.com/forinda)! - README: links the component gallery on ui.clarusjs.com and the parts reference on clarusjs.com ([#1203](https://github.com/forinda/clarusjs/issues/1203)).
- Updated dependencies [[`6509eb5`](https://github.com/forinda/clarusjs/commit/6509eb508d45bb5179a9af79781e35b8357c4d0c), [`67044e6`](https://github.com/forinda/clarusjs/commit/67044e66240132bad3573630cb636bfc2d4691b8), [`b676fc2`](https://github.com/forinda/clarusjs/commit/b676fc2ea4ee469cc716597222cef1707c87e7b8), [`50a737e`](https://github.com/forinda/clarusjs/commit/50a737e55340b2c26fac97e8f4b5f283bf42bb3f)]:
  - @clarusjs/ui-primitives@0.5.2

## 0.7.0

### Minor Changes

- [#1274](https://github.com/forinda/clarusjs/pull/1274) [`ead7f42`](https://github.com/forinda/clarusjs/commit/ead7f42328129747943cb28c75f00d20d19ecb44) Thanks [@forinda](https://github.com/forinda)! - Accordion ([#1243](https://github.com/forinda/clarusjs/issues/1243)): an icon in the `icon` slot replaces the marker, at the header's end, turned when the item opens; a
  disabled item is dimmed and takes no clicks; a rule for the optional `accordion` root.

- [#1094](https://github.com/forinda/clarusjs/pull/1094) [`ea60087`](https://github.com/forinda/clarusjs/commit/ea60087b5d0d8403e4a4ffe47447669757816482) Thanks [@forinda](https://github.com/forinda)! - Derived colour tokens (D2). The card, popover and sidebar surfaces now alias `--ui-bg` / `--ui-fg` / `--ui-border`,
  and the accent brings its own `--ui-ring`, a new `--ui-accent-hover` (`color-mix(in oklch, var(--ui-accent), black
10%)`) and `--ui-accent-soft` (`color-mix(in oklch, var(--ui-accent) 12%, var(--ui-bg))`), which `--ui-secondary`,
  `--ui-muted-bg` and `--ui-sidebar-accent` follow. They're declared on `:where(:root, [data-theme], [data-ui-theme])`,
  so setting `--ui-accent` (or `--ui-bg`) on the root, on a `[data-theme]` region or on any element marked
  `data-ui-theme` recomputes all of them; set any derived token yourself to override it. New: `data-theme="dark"` or
  `"light"` on any element gives that region the mode's colours. Changes what overriding one token does: overriding
  `--ui-accent` alone now also moves the ring and tints. Visibly: the soft tint is a hair different (`#e3f2f2` before,
  the 12% mix now), the default button darkens on hover instead of brightening, and floating surfaces (popovers, menus,
  listboxes) take their text from `--ui-popover-fg` (an extra `color: var(--ui-fg)` overrode it, [#828](https://github.com/forinda/clarusjs/issues/828)).

- [#1274](https://github.com/forinda/clarusjs/pull/1274) [`6b5a8d6`](https://github.com/forinda/clarusjs/commit/6b5a8d67734dae7becb8d956339ee17c59ec39c5) Thanks [@forinda](https://github.com/forinda)! - New: styles for ui-primitives' `file-drop` ([#1244](https://github.com/forinda/clarusjs/issues/1244)): a dashed drop zone that lights up while files are over it and
  shows the hidden input's keyboard focus, a danger border after a refusal, a label and hints, and a list of files with a preview (or the file extension when no icon fills the slot), name,
  size and a 24px remove button (× when no icon fills its slot).

- [#1274](https://github.com/forinda/clarusjs/pull/1274) [`4076d32`](https://github.com/forinda/clarusjs/commit/4076d329711d52c9f0dc573f3ff67a4a8f9bbe06) Thanks [@forinda](https://github.com/forinda)! - New: styles for ui-primitives' `listbox` ([#1213](https://github.com/forinda/clarusjs/issues/1213)): the list on its own in the page, group labels, a list that's a Tab
  stop scrolling past 320px. For combobox and listbox options: `option-description` (a second line, under a picked
  option's check) and disabled options in the muted colour ([#1245](https://github.com/forinda/clarusjs/issues/1245)).

- [#1274](https://github.com/forinda/clarusjs/pull/1274) [`caa9fb9`](https://github.com/forinda/clarusjs/commit/caa9fb913a09f609784b334e0c5e3789df1b8d35) Thanks [@forinda](https://github.com/forinda)! - Menu ([#1241](https://github.com/forinda/clarusjs/issues/1241)): styles for checkbox and radio items (a check or a dot while checked, unless their `indicator` slot has an
  icon), groups and their labels, separators, shortcuts, and submenus (a › chevron unless the `chevron` slot has one,
  mirrored right to left; the open trigger stays tinted; the list beside it). Items are now flex rows, so an icon sits
  before the text and a shortcut at the end.

- [#1271](https://github.com/forinda/clarusjs/pull/1271) [`f8bad1a`](https://github.com/forinda/clarusjs/commit/f8bad1ab51e34d570aa5a716cc682b0e00e210bb) Thanks [@forinda](https://github.com/forinda)! - New: styles for ui-primitives' `otp-field` ([#1217](https://github.com/forinda/clarusjs/issues/1217)): the boxes (`otp-cell`, with `data-filled` and `data-active`), the
  unseen input over them (`otp-input`), the active box in `--ui-ring` (in forced colours, `Highlight`).

- [#1092](https://github.com/forinda/clarusjs/pull/1092) [`bc8ef08`](https://github.com/forinda/clarusjs/commit/bc8ef08e08c17f0c5ce4bc5e48a1c1ab6aa698a3) Thanks [@forinda](https://github.com/forinda)! - New tokens: radius, motion, layer and focus scales. `--ui-radius-sm` (half of `--ui-radius`), `--ui-radius-md`,
  `--ui-radius-lg` (1.5×) and `--ui-radius-full`; `--ui-duration-fast` (150ms) and `--ui-duration-normal` (200ms) with
  `--ui-ease-standard` and `--ui-ease-enter` (Material 3's curves); `--ui-z-overlay` (50) and `--ui-z-toast` (60); and
  `--ui-focus-width` / `--ui-focus-offset` (2px). Every rule reads them instead of literals. Visibly: items inside menus,
  lists, tabs and toolbars are rounded 4px instead of 6px (half the default radius, so nested corners follow their
  container), date segments keep 4px, sheets slide in on an ease-out-quint curve, and toasts sit above open popovers
  and editor suggestions.

- [#1274](https://github.com/forinda/clarusjs/pull/1274) [`c1c8154`](https://github.com/forinda/clarusjs/commit/c1c8154fcf474c4d1344164dcfd81ec6d6a4cae6) Thanks [@forinda](https://github.com/forinda)! - New: a segmented control, `data-variant="segmented"` on a `toggle-group` (one muted track, the pressed item raised on
  it), and a drawer's handle, `data-part="sheet-handle"` (your own element, a bar atop a sheet) ([#1220](https://github.com/forinda/clarusjs/issues/1220)).

- [#1274](https://github.com/forinda/clarusjs/pull/1274) [`12e8316`](https://github.com/forinda/clarusjs/commit/12e8316ae0a35e3e53c576a1aa7cbcd76dbd586c) Thanks [@forinda](https://github.com/forinda)! - New: styles for ui-primitives' `slider` ([#1216](https://github.com/forinda/clarusjs/issues/1216)): a rail with the fill between `--ui-slider-lo` and `--ui-slider-hi`,
  round thumbs (`--ui-slider-thumb`, focus ring on the thumb), a range's thumbs taking presses on themselves only, marks
  under the track, 24px-high targets; in forced colours a bordered rail and a `Highlight` fill.

- [#1274](https://github.com/forinda/clarusjs/pull/1274) [`cc44e71`](https://github.com/forinda/clarusjs/commit/cc44e713e19ccc43ea46d9b451c628ec1aed437a) Thanks [@forinda](https://github.com/forinda)! - Styles for the parts' new slots: a checkbox with an icon in its `indicator` slot draws its own box, the icon on it
  while checked; the combobox's `chevron` at the end of its control; the listbox's `empty` state; composed rows hidden
  while filtered out. Empty slots take no room, so nothing changes until you fill one.

- [#1096](https://github.com/forinda/clarusjs/pull/1096) [`5840f05`](https://github.com/forinda/clarusjs/commit/5840f05491aeb90fcc8da36e57e7521c6bee969c) Thanks [@forinda](https://github.com/forinda)! - Status roles (D3). New `--ui-info` / `--ui-info-fg` (blue, hue 250), and for danger, warning, success and info a
  derived soft container and its text: `--ui-<role>-soft` (`color-mix(in oklab, var(--ui-<role>) 12%, var(--ui-bg))`) and
  `--ui-<role>-soft-fg`. Light warning moves to amber, hue 75, matching dark (`#8d5e00`, was the red-orange `#b54708`,
  13° from danger). Toasts of type info take `--ui-info` instead of the accent. `--ui-accent-soft` and `--ui-subtle` now
  mix in oklab too (in oklch the dark `--ui-subtle` came out with no hue, which renders as a faint red-brown). Visibly:
  light warnings are amber and info toasts blue. In the ui.clarusjs.com registry, the badge's destructive, success and
  warning variants are soft (tinted container, coloured text) and a new info variant joins them; alerts keep their text
  in the body colour, with the status colour on the border and icons, and gain an info variant.

- [#1093](https://github.com/forinda/clarusjs/pull/1093) [`94c2f78`](https://github.com/forinda/clarusjs/commit/94c2f78b4435abcf5c298381550375fa5c3899de) Thanks [@forinda](https://github.com/forinda)! - New type tokens, and `--ui-font-size` in rem. `--ui-font-size` is now `0.875rem` instead of `14px`: the same at the
  browser's default, larger or smaller for readers who changed theirs. New: `--ui-type-ratio` (1.2), `--ui-text-xs`,
  `-sm`, `-md`, `-lg`, `-xl`, `-2xl`, `--ui-leading-tight` / `-normal` and `--ui-weight-regular` / `-medium` /
  `-semibold` / `-bold`; every rule reads them instead of `calc(var(--ui-font-size) ± Npx)` and literal weights.
  Visibly: fewer sizes. Large controls' text and dialog and sheet titles are 16.8px (was 16 and 18), dialog body text is
  14px (was 15), and the smallest labels are 12px (was 11 and 12). Labels, descriptions and errors stay 13px.

### Patch Changes

- [#1295](https://github.com/forinda/clarusjs/pull/1295) [`4612490`](https://github.com/forinda/clarusjs/commit/46124909ff69613e5969ec071bb2f981493eee2c) Thanks [@forinda](https://github.com/forinda)! - In forced colours (Windows High Contrast), the selected tab, the highlighted option of a combobox, autocomplete or listbox, and the selected editor suggestion are a Highlight fill with HighlightText. Before, forced colours dropped the colour, accent underline and tint that marked them, so they looked like the others.

- [#1295](https://github.com/forinda/clarusjs/pull/1295) [`3746875`](https://github.com/forinda/clarusjs/commit/37468751007722f36eb7709a488533e71cd8a24d) Thanks [@forinda](https://github.com/forinda)! - Every selector now weighs nothing, as the README promises: a part's state attributes (`[aria-selected]`, `[data-highlighted]`, `[aria-pressed]`, `[data-type]`…) and the elements inside it (the switch's `input`, the sidebar's links) moved inside `:where()`, so a rule of yours at any weight overrides them. Only pseudo-classes (`:hover`, `:focus-visible`, `:checked`…) and pseudo-elements (`::after`) still add their own weight, so the focus ring and other states keep winning over a part's resting look ([#828](https://github.com/forinda/clarusjs/issues/828)).

  The look is unchanged. The hover rules of toggles, editor tools and sidebar links now skip the pressed or current item (which kept its own look on hover before, too), and in forced colours the focus ring is CanvasText on every part, set in the focus rules themselves.

  With the weights equal, two rules now apply as written: a picked option filtered out of a listbox (`[hidden]`) is hidden, and a disabled option in a listbox group keeps its not-allowed cursor.

- [#1098](https://github.com/forinda/clarusjs/pull/1098) [`29a82c9`](https://github.com/forinda/clarusjs/commit/29a82c99409f77cdde3cee82afe6dbcb8b495a98) Thanks [@forinda](https://github.com/forinda)! - `--ui-accent-hover` lightens in dark mode instead of darkening (`light-dark()`: 10% black in light, 20% white in dark), so a primary button's text gains contrast on hover (6.91:1 at rest, 8.62:1 hovered; it was 5.30:1).

- [#1098](https://github.com/forinda/clarusjs/pull/1098) [`f1cc8f7`](https://github.com/forinda/clarusjs/commit/f1cc8f79eccd1f4fa947125d74cc866da1d86444) Thanks [@forinda](https://github.com/forinda)! - Dark `--ui-chart-1` is the dark accent (`#69a8a9`), as light's series 1 is the light accent; it had stayed the old, more saturated `#4cc9cb`.

- [#1091](https://github.com/forinda/clarusjs/pull/1091) [`8ecc958`](https://github.com/forinda/clarusjs/commit/8ecc9589d8c7f4c9ffcc4fdfb24580fb16dddd8f) Thanks [@forinda](https://github.com/forinda)! - Control boundaries and composite-field focus meet 3:1 (WCAG 1.4.11). `--ui-input` is now its own, darker grey
  (`#8a939c` light, 3.1:1 on the background; `#5e7173` dark, 3.4:1) instead of a copy of `--ui-border`, which stays the
  light, decorative line for cards, menus and dividers. Visibly: input, select, combobox, date, time, number and chip
  fields, the editor and the switch's off track have a darker outline. The combobox, chip input, date and time fields,
  number field and editor now show focus with the same 2px `--ui-ring` outline (2px offset) as every other control,
  instead of a 1px border colour change and a faint 3px `--ui-accent-soft` halo.

- [#1098](https://github.com/forinda/clarusjs/pull/1098) [`ccb46f8`](https://github.com/forinda/clarusjs/commit/ccb46f8c50ab2677a315beca080165782571df3d) Thanks [@forinda](https://github.com/forinda)! - Checkboxes and radios never go below 18px, and switches below 36×20 (thumb 16px), whatever `--ui-space`: at Compact density (3px) they had shrunk to 13.5px and 27×15.

- [#1097](https://github.com/forinda/clarusjs/pull/1097) [`3e667ff`](https://github.com/forinda/clarusjs/commit/3e667ffd856278c5eab07057fea7a8050329ce60) Thanks [@forinda](https://github.com/forinda)! - Dark mode as a remap, not an inversion. New `--ui-raised` (cards, sidebars) and `--ui-overlay` (popovers, menus,
  listboxes) surface tokens: the background in light, and in dark 0.04 and 0.08 OKLCH lightness above it (`#1b2424`,
  `#252d2d`), so floating surfaces stand apart from the page instead of relying on a border and shadow. `--ui-card` and
  `--ui-sidebar` now alias `--ui-raised`, `--ui-popover` aliases `--ui-overlay`. The dark accent is the light one 0.2
  lighter with 20% less chroma (`#69a8a9`, was the more saturated `#4cc9cb`; 6.5:1 on the background, 6.9:1 under its
  text). Dark neutrals share the accent's hue (197), and the dark `--ui-input` is lighter (`#6b7f7f`) so control
  boundaries keep 3:1 on the overlay surface too. Visibly in dark: popovers, menus and cards are a step lighter than the
  page, and the primary button and links are a calmer teal.

- [#1098](https://github.com/forinda/clarusjs/pull/1098) [`8fec383`](https://github.com/forinda/clarusjs/commit/8fec38391f27d87cd7f88fe6db10e020c3451252) Thanks [@forinda](https://github.com/forinda)! - Forced colours (Windows High Contrast): a pressed toggle, toggle-group item or editor tool (`aria-pressed="true"`) is a `Highlight` fill with `HighlightText`, with `forced-color-adjust: none` so the browser's Canvas backplate doesn't hide the text. Its tint, accent border and bar are all dropped in forced colours, so it had looked like the others.

- [#1098](https://github.com/forinda/clarusjs/pull/1098) [`0f16cb5`](https://github.com/forinda/clarusjs/commit/0f16cb5ee1c7590f975b9a6691f127cb4aa99a7d) Thanks [@forinda](https://github.com/forinda)! - Forced colours (Windows High Contrast): a switch keeps its track (a `CanvasText` border, a `CanvasText` thumb; on, a `Highlight` track with a `HighlightText` thumb), and the sidebar's current page is underlined. Both had been drawn by fills and a box-shadow alone, which forced colours drop.

- [#1095](https://github.com/forinda/clarusjs/pull/1095) [`96b2995`](https://github.com/forinda/clarusjs/commit/96b2995b46dbf7b7ed2033927844bd973391e5d4) Thanks [@forinda](https://github.com/forinda)! - Neutral secondary and muted fills, and light neutrals tinted toward the accent (D2). A new derived `--ui-subtle`
  (`color-mix(in oklch, var(--ui-fg) 6%, var(--ui-bg))`) is what `--ui-secondary`, `--ui-muted-bg` and
  `--ui-sidebar-accent` now follow, instead of the accent's soft tint, which stays for selection (highlighted options,
  selected items). Visibly: the secondary button, muted panels, skeletons, toolbar and sidebar hovers are a light
  neutral grey instead of teal, so the secondary button no longer reads as a weaker primary; ghost and outline buttons
  hover to the same grey. The light text, muted text, border and input colours move from blue-grey (hue about 250) to the
  accent's teal hue at the same lightness: `[#112323](https://github.com/forinda/clarusjs/issues/112323)`, `[#576869](https://github.com/forinda/clarusjs/issues/576869)`, `#c6d3d3` and `[#869595](https://github.com/forinda/clarusjs/issues/869595)` (contrast unchanged: 16.3, 5.85,
  1.54 and 3.11:1 on white).

- [#1098](https://github.com/forinda/clarusjs/pull/1098) [`e9ab90b`](https://github.com/forinda/clarusjs/commit/e9ab90b56c571e86dd6adeef69f8b84ca4685fee) Thanks [@forinda](https://github.com/forinda)! - The sidebar's current page is a selection again: `--ui-sidebar-accent` is the soft accent tint (`--ui-accent-soft`), and the current link gets an accent bar at its start edge, so it stays visible in dark mode, where `--ui-subtle` matched the raised surface. The sidebar hover stays the neutral `--ui-muted-bg`.

- [#1098](https://github.com/forinda/clarusjs/pull/1098) [`ffaf7d2`](https://github.com/forinda/clarusjs/commit/ffaf7d297cd56e6e94bbf077151b4b62c3b0a6cd) Thanks [@forinda](https://github.com/forinda)! - Sizing on the control scale. `--ui-control-sm|md|lg` are clamped with `max(24px, …)`, so a dense `--ui-space` (the
  builder's Compact, 3px) no longer makes small controls 22.5px, under the 24px target size (WCAG 2.5.8). Tabs sit on
  `--ui-control-md` (36px; were about 34px from padding and line-height). Switch (36×20, 16px knob) and checkbox and
  radio (18px) geometry now follow `--ui-space`: the same sizes at 4px, and they scale with density. In the
  ui.clarusjs.com registry, the link-variant button keeps a 24px minimum height (was 0).

- [#1098](https://github.com/forinda/clarusjs/pull/1098) [`cb05628`](https://github.com/forinda/clarusjs/commit/cb05628697f29b96947da20f66c09e727a644f0e) Thanks [@forinda](https://github.com/forinda)! - `--ui-subtle` (and so `--ui-secondary`, `--ui-muted-bg` and every neutral hover) mixes the text colour into `--ui-raised` instead of `--ui-bg`. Light is unchanged (raised is the background there). In dark a sidebar link's hover was invisible on the raised sidebar (1.00:1); it is now 1.14:1 there and 1.27:1 on the background.
- Updated dependencies [[`ead7f42`](https://github.com/forinda/clarusjs/commit/ead7f42328129747943cb28c75f00d20d19ecb44), [`27c7e89`](https://github.com/forinda/clarusjs/commit/27c7e89338cafe1bf884888929399116216849ea), [`99e3bb2`](https://github.com/forinda/clarusjs/commit/99e3bb24e5569d75dc9cd13e45012569cd655c05), [`9253456`](https://github.com/forinda/clarusjs/commit/9253456a6939ac9ad9aa40584d34ec8f56427ca9), [`6b5a8d6`](https://github.com/forinda/clarusjs/commit/6b5a8d67734dae7becb8d956339ee17c59ec39c5), [`4076d32`](https://github.com/forinda/clarusjs/commit/4076d329711d52c9f0dc573f3ff67a4a8f9bbe06), [`caa9fb9`](https://github.com/forinda/clarusjs/commit/caa9fb913a09f609784b334e0c5e3789df1b8d35), [`f8bad1a`](https://github.com/forinda/clarusjs/commit/f8bad1ab51e34d570aa5a716cc682b0e00e210bb), [`0a96cb0`](https://github.com/forinda/clarusjs/commit/0a96cb0b26eaefa33a73a02ed13da9bebc6b8b86), [`12e8316`](https://github.com/forinda/clarusjs/commit/12e8316ae0a35e3e53c576a1aa7cbcd76dbd586c), [`cc44e71`](https://github.com/forinda/clarusjs/commit/cc44e713e19ccc43ea46d9b451c628ec1aed437a)]:
  - @clarusjs/ui-primitives@0.5.0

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
