---
'@clarusjs/editor': minor
---

`toMarkdown(value, extensions)` from `@clarusjs/editor/markdown` (#1153): a document (JSON or a node) as Markdown, with no DOM, so it runs on the server. Every built-in node and mark writes CommonMark (with GitHub's `~~` and `- [ ]`), text is escaped where Markdown would read it as syntax, and an extension adds its own through `markdown` on a node spec (`(node, out) => string`) or a mark spec (`{ open, close }`).
