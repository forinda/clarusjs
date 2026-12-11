---
'@clarusjs/content': patch
---

The quiz `question` slot from #1190 is opt-in: `markdown({ quiz: { tag, from, slot: true } })`. With it, a question with inline Markdown (code, emphasis, links) fills the component's `question` slot with that HTML; theme-docs' quiz has the slot. Without it, every question is plain text in `[question]`, as before. A quiz component without the slot no longer fails the build.
