---
"clarusjs": minor
---

New: a folder layout's own top-level `@slot('x')` fills go to the innermost layout around it with a slot `x`, by the same rule as a page's fills (#850). A section layout (`src/pages/docs/+layout.tscl`) can put its menu in the root shell's `sidebar` while its pages fill its own `crumbs`; the page's fill wins when both fill the same slot. A name no layout around it has is a compile error at the fill with the closest name, and `clarusjs check` types each fill by the slot it goes to. Its fills read the contexts the layouts around them provide. A folder layout that fills its parent layouts can't have a `<script server>` (its fills and its markup would each run it): load its data in a `+layout.load.ts`. Before, such a fill failed the build. Minor: a new capability, nothing that compiled before changes.
