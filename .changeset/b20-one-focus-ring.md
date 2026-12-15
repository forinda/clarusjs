---
'@clarusjs/ui': patch
---

One focus ring per focus. A box around a text entry (a combobox's or chip input's control, a number field's group, a date's or time's segments, the editor) drew its ring through `:focus-within`, while the shared rule ringed the entry inside it too, so two rings nested. The box now rings only while its entry has focus (`:has(… :focus-visible)`) and the entry draws none. A button inside the box, such as a chip's remove button or a number field's step button, rings itself and the box doesn't. The entries are left out within the shared rule itself, so a second copy of it loaded later can't bring their ring back. Mark your own box `data-focus-box` for the same behaviour: an input, textarea or editor inside it leaves the ring to the box. The registry's input group and chat composer do this.
