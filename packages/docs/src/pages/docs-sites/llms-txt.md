---
title: "llms.txt and AI tools"
group: "Deploying"
order: 2
description: "Write llms.txt and llms-full.txt from your pages at build time, for AI tools (llmstxt.org)."
---

# llms.txt and AI tools

<p class="td-lead">The theme can write <code>llms.txt</code> and <code>llms-full.txt</code> from your pages, so AI tools read your docs as text.</p>

`themeDocs({ llms })` writes two files for AI tools after the build, as [llmstxt.org](https://llmstxt.org) describes:

```ts
themeDocs({ llms: { title: 'My docs', summary: 'What the project is, in a sentence.', site: 'https://example.com' } })
```

- **`/llms.txt`:** the title and summary, then each sidebar group with its pages as links, with their descriptions from the frontmatter. Groups come in the order of their pages' `order`; pages without a group come last.
- **`/llms-full.txt`:** the same pages' text, one after another. A Markdown page is its Markdown, without frontmatter or imports; a template page is its built page's text.

Pages hidden from the sidebar, dynamic routes and the 404 and 500 pages aren't listed. Without `site`, links are root-relative.
