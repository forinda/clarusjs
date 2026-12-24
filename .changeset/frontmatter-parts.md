---
'@clarusjs/theme-docs': minor
---

A page's frontmatter turns parts of the docs layout off: `toc: false` ("On this page"), `prev: false` and `next: false` (a side of the pager), `editLink: false`, `lastUpdated: false`; `wide: true` widens the page. The layout takes a new `frontmatter` input (a Markdown page passes it); `pageFooter` takes `prev`, `next`, `edit` and `updated`. Pass `frontmatter` on from your own layout to use them (#915).
