---
"@clarusjs/content": patch
---

Frontmatter after a UTF-8 byte-order mark is read as frontmatter, and an empty block (`---` then `---`) is an empty frontmatter instead of two rules. Heading ids written with `{#id}` are reserved before the made ones, so `## Intro` twice next to `{#intro-1}` gives `intro` and `intro-2`, not `intro-1-1`. The docs say where a Markdown page's images go (#1970).
