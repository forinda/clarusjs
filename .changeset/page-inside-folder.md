---
'clarusjs': minor
---

A page named like a folder counts as inside it: `src/pages/admin.tscl` (the page `/admin`) is now wrapped in `src/pages/admin/+layout.tscl`, as `admin/index.tscl` is, and as the folder's `+guard.ts` and the `layouts` option's `include: ['/admin/*']` already applied to it. A site with both `admin.tscl` and an `admin/+layout.tscl` sees that layout around `/admin` after updating; if that isn't wanted, give the page `@layout none` (no folder or config layouts) or move it out of the folder's name.
