---
'@clarusjs/ui-primitives': minor
---

Swap a part's pieces for your own. Slots: `checkbox`'s `indicator` (your check icon, over a plain box while checked
or mixed), `combobox`'s `chevron` (after the input; a click toggles the list), `listbox`'s `empty` (shown while
nothing matches). Compose mode for `listbox` and `combobox`: instead of an options array, write the rows yourself,
any markup marked `data-part="option"` with `data-value` (`data-disabled`, `data-label`, an `option-description`,
optional `listbox-group` wrappers with a `listbox-group-label`); the part wires them in place (ids, role, ARIA, keys,
picks, hidden while filtered) and never re-renders them, so what's inside keeps its state and focus. The helpers
`compose-rows.ts` and `slot-copy.ts` are exported for parts of your own.
