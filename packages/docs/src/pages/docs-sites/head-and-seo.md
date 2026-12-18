---
title: "Head tags and SEO"
group: "Writing"
order: 9
description: "A page's <head> from its frontmatter: description, social cards, extra tags; and what search engines get."
---

# Head tags and SEO

<p class="td-lead">A page's frontmatter fills its <code>&lt;head&gt;</code>: title, description, social cards and any extra tags.</p>

Frontmatter `head` adds tags to the page's `<head>`, and `titleTemplate: false` uses the title as written instead of the site's template:

```md
---
title: Release notes
titleTemplate: false
head:
  - [meta, { name: robots, content: noindex }]
---
```

A page's own social card image goes in `image` (`image: /cards/release.png`); with the plugin's `site` option, every page gets a canonical URL and social cards anyway.

In the [sitemap](/reference/vite-plugin#sitemap), a page is dated by its file's last commit. `lastmod: 2026-11-01` sets the date instead, and `sitemap: false` leaves the page out.

Structured data goes in `jsonLd` (an object, or a list of them), written as JSON-LD:

```md
---
jsonLd:
  "@context": https://schema.org
  "@type": HowTo
  name: Write a Markdown page
---
```

They become a `<cl-head>` block, which works in any `.tscl` page too (see the plugin's `head` option).
