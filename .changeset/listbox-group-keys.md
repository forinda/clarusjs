---
"@clarusjs/ui-primitives": patch
---

The listbox keys its option groups by name (and how many groups of that name came before), not by position: filtering that hides a group no longer rebuilds every option in the groups after it (#845).
