---
'@clarusjs/theme-docs': patch
---

A page title taken from a Markdown page's `# ` heading (no frontmatter `title`) is its text (#2033): without its attributes (`{#start}`, `{.wide}`), closing `#`s or inline Markdown (code spans, emphasis, links), and never a `# ` line inside a fenced code block or the frontmatter. It shows in the sidebar, the pager and llms.txt.
