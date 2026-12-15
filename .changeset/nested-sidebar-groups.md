---
'@clarusjs/theme-docs': minor
---

The sidebar takes groups inside groups (#1498): an item with `items` is a group, to any depth, shown as a nested list with its own disclosure. The groups holding the current page are open, `collapsed` works at every level, a page's frontmatter `group` can name a nested group, and previous and next walk the pages in sidebar order. New in `nav.ts`: `isGroup()`, `pagesIn()` and `holds()`; `Group['items']` is now `readonly (Item | Group)[]`, so code that reads a group's items as pages should use `pagesIn(group.items)`.
