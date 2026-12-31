---
'clarusjs': patch
---

Sitemap `lastmod` dates follow content changes (#2132):
- a commit listed in `.git-blame-ignore-revs` (or `blame.ignoreRevsFile`) dates nothing it modifies, and a pure rename keeps the content's date;
- a page's `.load.ts` counts with its file;
- a pages folder behind a symlink (a workspace package in `node_modules`) is read where it really is, instead of getting no dates;
- a shallow clone, whose one commit would date every page, writes no git dates and warns, naming `fetch-depth: 0`;
- a sitemap index dates each sitemap file by its newest page.
