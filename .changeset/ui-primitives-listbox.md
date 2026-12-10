---
'@clarusjs/ui-primitives': minor
---

New part: `listbox.tscl` (#1213), `role="listbox"` on its own (a command palette, a filterable list in a panel). Options
`{ value, label, description?, disabled?, group? }`, in labelled groups; `[(value)]`, or `[(values)]` with `multiple`;
↑ ↓ Home End past disabled options, Enter (and Space on the list) picks, typeahead on the list. The active option is
named by `aria-activedescendant` on the list (one Tab stop) or, with `input` (an input's id), on that input, which
keeps focus and takes the keys while `[query]` filters by label and description; `empty` is said when nothing matches.
`(select)` (`{ value, selected }`) comes first and `$info.cancel()` keeps it from happening.

Combobox options take a `description` (a second line in `data-part="option-description"`, linked with
`aria-describedby` and matched by the search) and `disabled` (`aria-disabled`, `data-disabled`; skipped by the keys,
never picked) (#1245). Options without them render as before.
