---
title: "Snippets and includes"
group: "Writing"
order: 7
description: "Include code from your project's files, or another Markdown file, in a page."
---

# Snippets and includes

<p class="td-lead">Pages can show code straight from your project's files, and share text through includes, so they never drift from the source.</p>

Show a file, or part of it, with `<<<`. `@` is the project root; regions are marked with `#region name` and `#endregion` comments:

```md
<<< @/src/nav.ts#edit [src/nav.ts]
```

<<< @/src/nav.ts#edit [src/nav.ts]

The code above is this site's real `src/nav.ts`, read when the site is built. Include shared Markdown with `<!-- @include: ./part.md -->` (or `#region` of it); its relative links are rewritten to work from the including page:

```md
<!-- @include: ../../parts/requirements.md -->
```

<!-- @include: ../../parts/requirements.md -->

In development, editing a snippet's file or an included file updates the page.
