---
'clarusjs': patch
---

Two page files that are the same route (`admin.tscl` and `admin/index.tscl`, a page and a Markdown page, or `[id]` and `[slug]` in one folder) now fail the build, and the dev server's pages, naming both files, instead of one of them winning silently.
