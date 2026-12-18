---
'clarusjs': minor
---

A page named like a folder counts as inside it: `src/pages/admin.tscl` (the page `/admin`) is now wrapped in `src/pages/admin/+layout.tscl`, as `admin/index.tscl` is, and as the folder's `+guard.ts` and the `layouts` option's `include: ['/admin/*']` already applied to it. A site with both `admin.tscl` and an `admin/+layout.tscl` sees that layout around `/admin` after updating; move the page to `admin/index.tscl` with `@layout none`, or set the folder's layout another way, if that isn't wanted.
