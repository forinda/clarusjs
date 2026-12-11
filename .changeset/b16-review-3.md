---
'clarusjs': patch
'@clarusjs/theme-docs': patch
'@clarusjs/ui-primitives': patch
---

Batch 16 review fixes, third round:

- **clarusjs:**
  - Offline, a failed Back that took over from a Back still loading goes back to the page shown, not to the entry whose page never rendered.
  - The development `@if` attach warning no longer throws on a file input with a `value` attribute, and treats a list box (`size` above 1) without `selected` as starting with nothing selected.
  - Dev pre-bundling of a package's component imports skips a `<style>` block's `@import`, and reads a script import with a comment in it.
- **theme-docs:**
  - The phone site menu closes at any width where its styles stop applying, fractional widths included.
  - Header links are deduplicated by destination only, so a link named like a section but going elsewhere stays.
- **ui-primitives:** `dragDrop` only treats editable content inside the item as a field, so a board inside an editable region still drags.
